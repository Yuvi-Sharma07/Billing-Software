require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const { PrismaClient } = require('@prisma/client');

const app = express();
const prisma = new PrismaClient();
const PORT = process.env.PORT || 5000;
// Listen only on this computer, so other devices on the network cannot reach
// the API or the billing data.
const HOST = process.env.HOST || '127.0.0.1';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const hostnameOf = (hostHeader) => String(hostHeader || '').replace(/:\d+$/, '').toLowerCase();

// Reject requests whose Host header is not this computer (blocks DNS-rebinding
// tricks where a website points its own domain at 127.0.0.1).
app.use((req, res, next) => {
  if (HOST === '127.0.0.1' && !LOCAL_HOSTNAMES.has(hostnameOf(req.headers.host))) {
    return res.status(403).json({ error: 'Forbidden.' });
  }
  next();
});

// Only pages served from this computer (the app itself) may call the API, so
// other websites open in the browser cannot read or change the data.
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
app.use(cors({ origin: (origin, callback) => callback(null, !origin || LOCAL_ORIGIN.test(origin)) }));
app.use(express.json());

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isBlank = (value) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

function toInt(value, field) {
  const n = Number(value);
  if (isBlank(value) || !Number.isInteger(n)) throw new HttpError(400, `${field} must be a whole number.`);
  return n;
}

function toNumber(value, field, { min, greaterThan } = {}) {
  const n = Number(value);
  if (isBlank(value) || !Number.isFinite(n)) throw new HttpError(400, `${field} must be a number.`);
  if (min !== undefined && n < min) throw new HttpError(400, `${field} must be at least ${min}.`);
  if (greaterThan !== undefined && n <= greaterThan) throw new HttpError(400, `${field} must be greater than ${greaterThan}.`);
  return n;
}

function toDate(value, field) {
  if (isBlank(value)) throw new HttpError(400, `${field} is required.`);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${field} is not a valid date.`);
  return d;
}

function requiredString(value, field) {
  if (isBlank(value)) throw new HttpError(400, `${field} is required.`);
  return String(value).trim();
}

const optionalString = (value) => (isBlank(value) ? null : String(value).trim());

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const idParam = (req) => toInt(req.params.id, 'ID');

// Returns the next free code for a prefix, e.g. CLI-0007 or INV-2026-0012.
// Based on the highest existing number, so deleting a record never causes a
// duplicate code.
async function nextSequence(db, model, field, prefix) {
  const rows = await db[model].findMany({
    where: { [field]: { startsWith: prefix } },
    select: { [field]: true }
  });
  const max = rows.reduce((highest, row) => {
    const n = parseInt(row[field].slice(prefix.length), 10);
    return Number.isFinite(n) && n > highest ? n : highest;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

// Works out an invoice's tax rate (as a percentage) for invoices created
// before the rate was stored on the invoice itself.
function invoiceTaxRate(invoice) {
  if (invoice.taxRate !== null && invoice.taxRate !== undefined) return invoice.taxRate;
  return invoice.subtotal > 0 ? (invoice.tax / invoice.subtotal) * 100 : 0;
}

function invoiceTotals(amounts, taxRate) {
  const subtotal = round2(amounts.reduce((sum, a) => sum + a, 0));
  const tax = round2(subtotal * (taxRate / 100));
  return { subtotal, tax, grandTotal: round2(subtotal + tax) };
}

// Recomputes an invoice's totals from its current items.
async function recalculateInvoice(tx, invoiceId) {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { items: { include: { pickup: true } } }
  });
  if (!invoice) return;
  const taxRate = invoiceTaxRate(invoice);
  const totals = invoiceTotals(invoice.items.map((item) => item.pickup.amount), taxRate);
  await tx.invoice.update({ where: { id: invoiceId }, data: { ...totals, taxRate } });
}

function parseClient(body, { partial = false } = {}) {
  const data = {};
  if (!partial || body.name !== undefined) data.name = requiredString(body.name, 'Name');
  for (const field of ['address', 'phone', 'email']) {
    if (!partial || body[field] !== undefined) data[field] = optionalString(body[field]);
  }
  return data;
}

function parseRate(body) {
  const isFlatRate = body.isFlatRate === true || body.isFlatRate === 'true';
  const data = {
    clientId: toInt(body.clientId, 'Client'),
    state: requiredString(body.state, 'State'),
    isFlatRate
  };
  if (isFlatRate) {
    data.flatPrice = toNumber(body.flatPrice, 'Flat price', { min: 0 });
    data.minWeight = 0;
    data.maxWeight = 0;
    data.pricePerKg = 0;
  } else {
    data.minWeight = toNumber(body.minWeight, 'Min weight', { min: 0 });
    data.maxWeight = toNumber(body.maxWeight, 'Max weight', { min: 0 });
    data.pricePerKg = toNumber(body.pricePerKg, 'Price per kg', { min: 0 });
    data.flatPrice = null;
    if (data.maxWeight < data.minWeight) throw new HttpError(400, 'Max weight must not be less than min weight.');
  }
  return data;
}

function parsePickup(body) {
  const pcs = toInt(body.pcs, 'PCS');
  if (pcs < 1) throw new HttpError(400, 'PCS must be at least 1.');
  return {
    date: toDate(body.date, 'Date'),
    clientId: toInt(body.clientId, 'Client'),
    cNoteNumber: requiredString(body.cNoteNumber, 'C-Note number').toUpperCase(),
    destinationState: requiredString(body.destinationState, 'State'),
    destinationCity: requiredString(body.destinationCity, 'City'),
    pcs,
    weight: toNumber(body.weight, 'Weight', { greaterThan: 0 }),
    amount: toNumber(body.amount, 'Amount', { min: 0 })
  };
}

// Validates the invoice payload and checks every pickup belongs to the client
// and is not already on another invoice.
async function parseInvoice(tx, body, invoiceId = null) {
  const clientId = toInt(body.clientId, 'Client');
  const taxRate = toNumber(body.taxRate, 'Tax rate', { min: 0 });
  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new HttpError(400, 'Select at least one pickup.');
  }
  const items = body.items.map((item) => ({
    pickupId: toInt(item.pickupId, 'Pickup'),
    amount: toNumber(item.amount, 'Pickup amount', { min: 0 })
  }));
  const ids = items.map((i) => i.pickupId);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'A pickup was selected twice.');

  const pickups = await tx.pickup.findMany({ where: { id: { in: ids } }, include: { invoiceItem: true } });
  if (pickups.length !== ids.length) throw new HttpError(400, 'One or more selected pickups no longer exist.');
  for (const p of pickups) {
    if (p.clientId !== clientId) throw new HttpError(400, `Pickup ${p.cNoteNumber} belongs to a different client.`);
    if (p.invoiceItem && p.invoiceItem.invoiceId !== invoiceId) {
      throw new HttpError(400, `Pickup ${p.cNoteNumber} is already on another invoice.`);
    }
  }
  return { clientId, taxRate, items };
}

// Today's date range for pickups. Pickup dates are stored as midnight UTC of
// the chosen calendar day, so compare against the server's local calendar day.
function todayRange() {
  const now = new Date();
  const key = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n, i) => (i === 0 ? String(n) : String(n).padStart(2, '0')))
    .join('-');
  const start = new Date(`${key}T00:00:00.000Z`);
  return { gte: start, lt: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

app.get('/api/dashboard', async (req, res) => {
  const [clientsCount, pickupsCount, invoicesTotal, paymentsTotal, recentPickups] = await Promise.all([
    prisma.client.count(),
    prisma.pickup.count({ where: { date: todayRange() } }),
    prisma.invoice.aggregate({ _sum: { grandTotal: true } }),
    prisma.payment.aggregate({ _sum: { amount: true } }),
    prisma.pickup.findMany({ take: 5, orderBy: { createdAt: 'desc' }, include: { client: true } })
  ]);

  const totalRev = invoicesTotal._sum.grandTotal || 0;
  const totalPaid = paymentsTotal._sum.amount || 0;
  const pending = round2(totalRev - totalPaid);

  res.json({
    revenue: totalRev,
    clients: clientsCount,
    todayPickups: pickupsCount,
    pendingPayments: pending > 0 ? pending : 0,
    recentActivity: recentPickups
  });
});

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

app.get('/api/clients', async (req, res) => {
  res.json(await prisma.client.findMany({ orderBy: { createdAt: 'desc' } }));
});

app.post('/api/clients', async (req, res) => {
  const data = parseClient(req.body);
  const clientCode = optionalString(req.body.clientCode)?.toUpperCase()
    || (await nextSequence(prisma, 'client', 'clientCode', 'CLI-'));
  res.json(await prisma.client.create({ data: { ...data, clientCode } }));
});

app.put('/api/clients/:id', async (req, res) => {
  const data = parseClient(req.body, { partial: true });
  res.json(await prisma.client.update({ where: { id: idParam(req) }, data }));
});

app.delete('/api/clients/:id', async (req, res) => {
  await prisma.client.delete({ where: { id: idParam(req) } });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Rates
// ---------------------------------------------------------------------------

app.get('/api/rates', async (req, res) => {
  res.json(await prisma.rateSlab.findMany({ include: { client: true } }));
});

app.post('/api/rates', async (req, res) => {
  res.json(await prisma.rateSlab.create({ data: parseRate(req.body) }));
});

app.put('/api/rates/:id', async (req, res) => {
  res.json(await prisma.rateSlab.update({ where: { id: idParam(req) }, data: parseRate(req.body) }));
});

app.delete('/api/rates/:id', async (req, res) => {
  await prisma.rateSlab.delete({ where: { id: idParam(req) } });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Pickups
// ---------------------------------------------------------------------------

app.get('/api/pickups', async (req, res) => {
  res.json(await prisma.pickup.findMany({
    include: { client: true, invoiceItem: true },
    orderBy: { date: 'desc' }
  }));
});

app.get('/api/pickups/unbilled/:clientId', async (req, res) => {
  const clientId = toInt(req.params.clientId, 'Client');
  const invoiceId = isBlank(req.query.invoiceId) ? null : toInt(req.query.invoiceId, 'Invoice');
  const pickups = await prisma.pickup.findMany({
    where: {
      clientId,
      OR: [
        { invoiceItem: null },
        ...(invoiceId ? [{ invoiceItem: { invoiceId } }] : [])
      ]
    },
    orderBy: { date: 'desc' }
  });
  res.json(pickups);
});

app.post('/api/pickups', async (req, res) => {
  res.json(await prisma.pickup.create({ data: parsePickup(req.body) }));
});

app.put('/api/pickups/:id', async (req, res) => {
  const pickupId = idParam(req);
  const data = parsePickup(req.body);

  const pickup = await prisma.$transaction(async (tx) => {
    const existing = await tx.pickup.findUnique({ where: { id: pickupId }, include: { invoiceItem: true } });
    if (!existing) throw new HttpError(404, 'Pickup not found.');
    if (existing.invoiceItem && existing.clientId !== data.clientId) {
      throw new HttpError(400, 'This pickup is already invoiced. Remove it from its invoice before changing the client.');
    }

    const updated = await tx.pickup.update({ where: { id: pickupId }, data });
    if (existing.invoiceItem) await recalculateInvoice(tx, existing.invoiceItem.invoiceId);
    return updated;
  });

  res.json(pickup);
});

app.delete('/api/pickups/:id', async (req, res) => {
  const pickupId = idParam(req);
  await prisma.$transaction(async (tx) => {
    const item = await tx.invoiceItem.findUnique({ where: { pickupId } });
    await tx.pickup.delete({ where: { id: pickupId } });
    if (item) await recalculateInvoice(tx, item.invoiceId);
  });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

app.get('/api/invoices', async (req, res) => {
  res.json(await prisma.invoice.findMany({ include: { client: true }, orderBy: { createdAt: 'desc' } }));
});

app.get('/api/invoices/:id', async (req, res) => {
  const invoice = await prisma.invoice.findUnique({
    where: { id: idParam(req) },
    include: { client: true, items: { include: { pickup: true } } }
  });
  if (!invoice) throw new HttpError(404, 'Invoice not found.');
  res.json({ ...invoice, taxRate: invoiceTaxRate(invoice) });
});

app.post('/api/invoices', async (req, res) => {
  const invoice = await prisma.$transaction(async (tx) => {
    const { clientId, taxRate, items } = await parseInvoice(tx, req.body);

    // Save the user's per-pickup amount overrides
    for (const item of items) {
      await tx.pickup.update({ where: { id: item.pickupId }, data: { amount: item.amount } });
    }

    const invoiceNumber = await nextSequence(tx, 'invoice', 'invoiceNumber', `INV-${new Date().getFullYear()}-`);
    return tx.invoice.create({
      data: {
        invoiceNumber,
        clientId,
        taxRate,
        ...invoiceTotals(items.map((i) => i.amount), taxRate),
        items: { create: items.map((i) => ({ pickupId: i.pickupId })) }
      },
      include: { items: true }
    });
  });
  res.json(invoice);
});

app.put('/api/invoices/:id', async (req, res) => {
  const invoiceId = idParam(req);

  const invoice = await prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { payments: true } });
    if (!existing) throw new HttpError(404, 'Invoice not found.');

    const { clientId, taxRate, items } = await parseInvoice(tx, req.body, invoiceId);
    if (clientId !== existing.clientId && existing.payments.length > 0) {
      throw new HttpError(400, 'This invoice has payments recorded against it, so its client cannot be changed.');
    }

    for (const item of items) {
      await tx.pickup.update({ where: { id: item.pickupId }, data: { amount: item.amount } });
    }

    await tx.invoiceItem.deleteMany({ where: { invoiceId } });
    return tx.invoice.update({
      where: { id: invoiceId },
      data: {
        clientId,
        taxRate,
        ...invoiceTotals(items.map((i) => i.amount), taxRate),
        items: { create: items.map((i) => ({ pickupId: i.pickupId })) }
      },
      include: { items: true }
    });
  });
  res.json(invoice);
});

app.delete('/api/invoices/:id', async (req, res) => {
  // Payments linked to this invoice are kept (their invoice link is cleared).
  await prisma.invoice.delete({ where: { id: idParam(req) } });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

app.get('/api/payments', async (req, res) => {
  res.json(await prisma.payment.findMany({ include: { client: true, invoice: true }, orderBy: { date: 'desc' } }));
});

app.post('/api/payments', async (req, res) => {
  const clientId = toInt(req.body.clientId, 'Client');
  const invoiceId = isBlank(req.body.invoiceId) ? null : toInt(req.body.invoiceId, 'Invoice');

  if (invoiceId) {
    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new HttpError(400, 'The selected invoice no longer exists.');
    if (invoice.clientId !== clientId) throw new HttpError(400, 'The selected invoice belongs to a different client.');
  }

  const payment = await prisma.payment.create({
    data: {
      clientId,
      invoiceId,
      amount: toNumber(req.body.amount, 'Amount', { greaterThan: 0 }),
      mode: requiredString(req.body.mode, 'Mode'),
      date: isBlank(req.body.date) ? new Date() : toDate(req.body.date, 'Date')
    }
  });
  res.json(payment);
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

app.get('/api/settings', async (req, res) => {
  let settings = await prisma.settings.findFirst();
  if (!settings) settings = await prisma.settings.create({ data: {} });
  res.json(settings);
});

app.put('/api/settings', async (req, res) => {
  const data = {
    companyName: requiredString(req.body.companyName, 'Company name'),
    address: optionalString(req.body.address),
    taxRate: toNumber(req.body.taxRate, 'Tax rate', { min: 0 })
  };
  const existing = await prisma.settings.findFirst();
  const settings = existing
    ? await prisma.settings.update({ where: { id: existing.id }, data })
    : await prisma.settings.create({ data });
  res.json(settings);
});

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

const UNIQUE_FIELD_MESSAGES = {
  cNoteNumber: 'C-Note Number already exists. Please use a unique C-Note Number.',
  clientCode: 'That client code is already in use.',
  invoiceNumber: 'That invoice number is already in use. Please try again.',
  pickupId: 'One of the selected pickups is already on another invoice.'
};

app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON.' });
  }
  if (err.code === 'P2002') {
    const target = [].concat(err.meta?.target || []);
    const field = Object.keys(UNIQUE_FIELD_MESSAGES).find((f) => target.some((t) => String(t).includes(f)));
    return res.status(409).json({ error: UNIQUE_FIELD_MESSAGES[field] || 'A record with these details already exists.' });
  }
  if (err.code === 'P2025') {
    return res.status(404).json({ error: 'Record not found.' });
  }
  if (err.code === 'P2003') {
    return res.status(400).json({ error: 'A linked record (such as the client) does not exist.' });
  }
  console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err);
  res.status(500).json({ error: 'Internal server error.' });
});

app.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}`);
});
