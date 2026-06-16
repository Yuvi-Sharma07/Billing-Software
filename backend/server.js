// Backend Server Entry - Restarted (async errors removed)
const express = require('express');
const cors = require('cors');
const { PrismaClient } = require('@prisma/client');

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  const originalSend = res.json;
  res.json = function (body) {
    if (res.statusCode >= 400) {
      console.error(`[ERROR] ${req.method} ${req.url}:`, body);
    }
    return originalSend.call(this, body);
  };
  next();
});

// --- DASHBOARD ---
app.get('/api/dashboard', async (req, res) => {
  try {
    const [clientsCount, pickupsCount, invoicesTotal, pendingPayments] = await Promise.all([
      prisma.client.count(),
      prisma.pickup.count({ where: { date: { gte: new Date(new Date().setHours(0,0,0,0)) } } }),
      prisma.invoice.aggregate({ _sum: { grandTotal: true } }),
      prisma.payment.aggregate({ _sum: { amount: true } })
    ]);

    // Very simple pending calculation: Invoices Total - Payments Total
    const totalRev = invoicesTotal._sum.grandTotal || 0;
    const totalPaid = pendingPayments._sum.amount || 0;
    const pending = totalRev - totalPaid;

    // Recent activity (last 5 pickups)
    const recentPickups = await prisma.pickup.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: { client: true }
    });

    res.json({
      revenue: totalRev,
      clients: clientsCount,
      todayPickups: pickupsCount,
      pendingPayments: pending > 0 ? pending : 0,
      recentActivity: recentPickups
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// --- CLIENTS ---
app.get('/api/clients', async (req, res) => {
  const clients = await prisma.client.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(clients);
});

app.post('/api/clients', async (req, res) => {
  try {
    // Auto-generate client code if not provided
    const count = await prisma.client.count();
    const clientCode = req.body.clientCode || `CLI-${(count + 1).toString().padStart(4, '0')}`;
    
    const client = await prisma.client.create({
      data: { ...req.body, clientCode }
    });
    res.json(client);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/clients/:id', async (req, res) => {
  try {
    const client = await prisma.client.update({
      where: { id: parseInt(req.params.id) },
      data: req.body
    });
    res.json(client);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/clients/:id', async (req, res) => {
  try {
    await prisma.client.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// --- RATES ---
app.get('/api/rates', async (req, res) => {
  const rates = await prisma.rateSlab.findMany({ include: { client: true } });
  res.json(rates);
});

app.post('/api/rates', async (req, res) => {
  try {
    const data = { ...req.body };
    if (data.clientId) data.clientId = parseInt(data.clientId);
    const rate = await prisma.rateSlab.create({ data });
    res.json(rate);
  } catch (error) {
    console.error("CREATE RATE ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/rates/:id', async (req, res) => {
  try {
    const data = { ...req.body };
    if (data.clientId) data.clientId = parseInt(data.clientId);
    const rate = await prisma.rateSlab.update({
      where: { id: parseInt(req.params.id) },
      data
    });
    res.json(rate);
  } catch (error) {
    console.error("UPDATE RATE ERROR:", error);
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/rates/:id', async (req, res) => {
  await prisma.rateSlab.delete({ where: { id: parseInt(req.params.id) } });
  res.json({ success: true });
});

// --- PICKUPS ---
app.get('/api/pickups', async (req, res) => {
  const pickups = await prisma.pickup.findMany({
    include: { client: true, invoiceItem: true },
    orderBy: { date: 'desc' }
  });
  res.json(pickups);
});

app.get('/api/pickups/unbilled/:clientId', async (req, res) => {
  const { invoiceId } = req.query;
  const pickups = await prisma.pickup.findMany({
    where: { 
      clientId: parseInt(req.params.clientId),
      OR: [
        { invoiceItem: null },
        ...(invoiceId ? [{ invoiceItem: { invoiceId: parseInt(invoiceId) } }] : [])
      ]
    },
    orderBy: { date: 'desc' }
  });
  res.json(pickups);
});

app.post('/api/pickups', async (req, res) => {
  try {
    const pickup = await prisma.pickup.create({
      data: {
        date: new Date(req.body.date),
        clientId: parseInt(req.body.clientId),
        cNoteNumber: req.body.cNoteNumber,
        destinationState: req.body.destinationState,
        destinationCity: req.body.destinationCity,
        pcs: parseInt(req.body.pcs),
        weight: parseFloat(req.body.weight),
        amount: parseFloat(req.body.amount)
      }
    });
    res.json(pickup);
  } catch (error) {
    console.error("CREATE PICKUP ERROR:", error);
    if (error.code === 'P2002' && error.meta?.target?.includes('cNoteNumber')) {
      return res.status(400).json({ error: 'C-Note Number already exists. Please use a unique C-Note Number.' });
    }
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/pickups/:id', async (req, res) => {
  try {
    const pickupId = parseInt(req.params.id);
    const pickup = await prisma.pickup.update({
      where: { id: pickupId },
      data: {
        date: new Date(req.body.date),
        clientId: parseInt(req.body.clientId),
        cNoteNumber: req.body.cNoteNumber,
        destinationState: req.body.destinationState,
        destinationCity: req.body.destinationCity,
        pcs: parseInt(req.body.pcs),
        weight: parseFloat(req.body.weight),
        amount: parseFloat(req.body.amount)
      }
    });

    // Cascade update to connected invoice
    const invoiceItem = await prisma.invoiceItem.findUnique({
      where: { pickupId: pickupId }
    });

    if (invoiceItem) {
      const invoiceId = invoiceItem.invoiceId;
      const invoice = await prisma.invoice.findUnique({
        where: { id: invoiceId },
        include: { items: { include: { pickup: true } } }
      });

      const taxRate = invoice.subtotal > 0 ? (invoice.tax / invoice.subtotal) : 0.18;
      
      const newSubtotal = invoice.items.reduce((sum, item) => sum + item.pickup.amount, 0);
      const newTax = newSubtotal * taxRate;
      const newGrandTotal = newSubtotal + newTax;

      await prisma.invoice.update({
        where: { id: invoiceId },
        data: {
          subtotal: newSubtotal,
          tax: newTax,
          grandTotal: newGrandTotal
        }
      });
    }

    res.json(pickup);
  } catch (error) {
    console.error("UPDATE PICKUP ERROR:", error);
    if (error.code === 'P2002' && error.meta?.target?.includes('cNoteNumber')) {
      return res.status(400).json({ error: 'C-Note Number already exists. Please use a unique C-Note Number.' });
    }
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/pickups/:id', async (req, res) => {
  try {
    await prisma.pickup.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// --- INVOICES ---
app.get('/api/invoices', async (req, res) => {
  const invoices = await prisma.invoice.findMany({
    include: { client: true },
    orderBy: { createdAt: 'desc' }
  });
  res.json(invoices);
});

app.get('/api/invoices/:id', async (req, res) => {
  const invoice = await prisma.invoice.findUnique({
    where: { id: parseInt(req.params.id) },
    include: { 
      client: true,
      items: { include: { pickup: true } }
    }
  });
  res.json(invoice);
});

app.post('/api/invoices', async (req, res) => {
  try {
    const { clientId, items, subtotal, tax, grandTotal } = req.body;
    
    // Generate invoice number
    const count = await prisma.invoice.count();
    const invoiceNumber = `INV-${new Date().getFullYear()}-${(count + 1).toString().padStart(4, '0')}`;

    // Update the pickup amounts with the user's overrides
    for (const item of items) {
      await prisma.pickup.update({
        where: { id: parseInt(item.pickupId) },
        data: { amount: parseFloat(item.amount) }
      });
    }

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        clientId: parseInt(clientId),
        subtotal: parseFloat(subtotal),
        tax: parseFloat(tax),
        grandTotal: parseFloat(grandTotal),
        items: {
          create: items.map(item => ({ pickupId: parseInt(item.pickupId) }))
        }
      },
      include: { items: true }
    });
    res.json(invoice);
  } catch (error) {
    console.error("Invoice Generation Error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/invoices/:id', async (req, res) => {
  try {
    const { clientId, items, subtotal, tax, grandTotal } = req.body;
    const invoiceId = parseInt(req.params.id);

    // Update pickup amounts
    for (const item of items) {
      await prisma.pickup.update({
        where: { id: parseInt(item.pickupId) },
        data: { amount: parseFloat(item.amount) }
      });
    }

    // Delete existing invoice items and recreate them
    await prisma.invoiceItem.deleteMany({ where: { invoiceId } });

    const invoice = await prisma.invoice.update({
      where: { id: invoiceId },
      data: {
        clientId: parseInt(clientId),
        subtotal: parseFloat(subtotal),
        tax: parseFloat(tax),
        grandTotal: parseFloat(grandTotal),
        items: {
          create: items.map(item => ({ pickupId: parseInt(item.pickupId) }))
        }
      },
      include: { items: true }
    });
    res.json(invoice);
  } catch (error) {
    console.error("Invoice Update Error:", error);
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/invoices/:id', async (req, res) => {
  try {
    await prisma.invoice.delete({ where: { id: parseInt(req.params.id) } });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// --- PAYMENTS ---
app.get('/api/payments', async (req, res) => {
  const payments = await prisma.payment.findMany({
    include: { client: true, invoice: true },
    orderBy: { date: 'desc' }
  });
  res.json(payments);
});

app.post('/api/payments', async (req, res) => {
  try {
    const payment = await prisma.payment.create({
      data: {
        clientId: parseInt(req.body.clientId),
        invoiceId: req.body.invoiceId ? parseInt(req.body.invoiceId) : null,
        amount: parseFloat(req.body.amount),
        mode: req.body.mode,
        date: new Date(req.body.date || Date.now())
      }
    });
    res.json(payment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// --- SETTINGS ---
app.get('/api/settings', async (req, res) => {
  let settings = await prisma.settings.findFirst();
  if (!settings) {
    settings = await prisma.settings.create({ data: {} });
  }
  res.json(settings);
});

app.put('/api/settings', async (req, res) => {
  let settings = await prisma.settings.findFirst();
  if (!settings) {
    settings = await prisma.settings.create({ data: req.body });
  } else {
    settings = await prisma.settings.update({
      where: { id: settings.id },
      data: req.body
    });
  }
  res.json(settings);
});

app.use((err, req, res, next) => {
  console.error("GLOBAL ERROR HANDLER CAUGHT:", err);
  res.status(500).json({ error: err.message || "Internal Server Error" });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
