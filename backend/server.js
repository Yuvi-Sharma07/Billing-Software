require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const express = require('express');
const cors = require('cors');
const { openDatabase } = require('./db');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT) || 5000;
// Listen only on this computer, so other devices on the network cannot reach
// the API or the billing data.
const HOST = process.env.HOST || '127.0.0.1';
const OPEN_BROWSER = process.env.OPEN_BROWSER === '1';

// All data lives in one file: <data folder>/billing.db
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.resolve(process.env.DB_PATH || path.join(DATA_DIR, 'billing.db'));
const BACKUP_DIR = path.join(path.dirname(DB_FILE), 'backups');
const BACKUPS_TO_KEEP = 30;

// The built frontend, served by this same server when present.
const STATIC_DIR = [
  process.env.STATIC_DIR,
  path.join(__dirname, 'public'),
  path.join(__dirname, '..', 'frontend', 'dist')
].find((dir) => dir && fs.existsSync(path.join(dir, 'index.html')));

// Use a database file from an older version if there is no billing.db yet:
// a dev.db copied into the data folder, or the old backend/prisma/dev.db.
function adoptOldDatabase() {
  if (process.env.DB_PATH || fs.existsSync(DB_FILE)) return;
  const candidates = [path.join(DATA_DIR, 'dev.db'), path.join(__dirname, 'prisma', 'dev.db')];
  const found = candidates.find((file) => fs.existsSync(file));
  if (found) {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    fs.copyFileSync(found, DB_FILE);
    console.log(`Copied your existing data from ${found} to ${DB_FILE}`);
  }
}

adoptOldDatabase();
const db = openDatabase(DB_FILE);

// Keeps one backup per day of use (the most recent 30).
function dailyBackup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const today = new Date().toISOString().slice(0, 10);
    const target = path.join(BACKUP_DIR, `billing-${today}.db`);
    if (!fs.existsSync(target)) db.backupTo(target);
    const old = fs.readdirSync(BACKUP_DIR)
      .filter((f) => /^billing-\d{4}-\d{2}-\d{2}\.db$/.test(f))
      .sort()
      .slice(0, -BACKUPS_TO_KEEP);
    for (const f of old) fs.unlinkSync(path.join(BACKUP_DIR, f));
  } catch (err) {
    console.warn('Could not write the daily backup:', err.message);
  }
}

// ---------------------------------------------------------------------------
// App and security
// ---------------------------------------------------------------------------

const app = express();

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

// Returns the date as milliseconds, the format stored in the database.
function toDate(value, field) {
  if (isBlank(value)) throw new HttpError(400, `${field} is required.`);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${field} is not a valid date.`);
  return d.getTime();
}

function requiredString(value, field) {
  if (isBlank(value)) throw new HttpError(400, `${field} is required.`);
  return String(value).trim();
}

const optionalString = (value) => (isBlank(value) ? null : String(value).trim());

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

const idParam = (req) => toInt(req.params.id, 'ID');

const byId = (rows) => new Map(rows.map((row) => [row.id, row]));

function mustExist(record, what) {
  if (!record) throw new HttpError(404, `${what} not found.`);
  return record;
}

// Returns the next free code for a prefix, e.g. CLI-0007 or INV-2026-0012.
// Based on the highest existing number, so deleting a record never causes a
// duplicate code.
function nextSequence(table, field, prefix) {
  const rows = db.raw
    .prepare(`SELECT "${field}" AS value FROM "${table}" WHERE substr("${field}", 1, ?) = ?`)
    .all(prefix.length, prefix);
  const max = rows.reduce((highest, row) => {
    const n = parseInt(row.value.slice(prefix.length), 10);
    return Number.isFinite(n) && n > highest ? n : highest;
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

// The invoice's tax rate as a percentage (worked out from the totals for
// invoices created before the rate was stored).
function invoiceTaxRate(invoice) {
  if (invoice.taxRate !== null && invoice.taxRate !== undefined) return invoice.taxRate;
  return invoice.subtotal > 0 ? round2((invoice.tax / invoice.subtotal) * 100) : 0;
}

function invoiceTotals(amounts, taxRate) {
  const subtotal = round2(amounts.reduce((sum, a) => sum + a, 0));
  const tax = round2(subtotal * (taxRate / 100));
  return { subtotal, tax, grandTotal: round2(subtotal + tax) };
}

// Recomputes an invoice's totals from its current items.
function recalculateInvoice(invoiceId) {
  const invoice = db.get('SELECT * FROM "Invoice" WHERE id = ?', invoiceId);
  if (!invoice) return;
  const amounts = db.all(
    'SELECT p.amount FROM "InvoiceItem" ii JOIN "Pickup" p ON p.id = ii.pickupId WHERE ii.invoiceId = ?',
    invoiceId
  ).map((r) => r.amount);
  const taxRate = invoiceTaxRate(invoice);
  const t = invoiceTotals(amounts, taxRate);
  db.run(
    'UPDATE "Invoice" SET subtotal = ?, tax = ?, grandTotal = ?, taxRate = ?, updatedAt = ? WHERE id = ?',
    t.subtotal, t.tax, t.grandTotal, taxRate, Date.now(), invoiceId
  );
}

function parseClient(body) {
  return {
    name: requiredString(body.name, 'Name'),
    address: optionalString(body.address),
    phone: optionalString(body.phone),
    email: optionalString(body.email)
  };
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
function parseInvoice(body, invoiceId = null) {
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

  for (const id of ids) {
    const p = db.get(
      'SELECT p.*, ii.invoiceId AS billedOn FROM "Pickup" p LEFT JOIN "InvoiceItem" ii ON ii.pickupId = p.id WHERE p.id = ?',
      id
    );
    if (!p) throw new HttpError(400, 'One or more selected pickups no longer exist.');
    if (p.clientId !== clientId) throw new HttpError(400, `Pickup ${p.cNoteNumber} belongs to a different client.`);
    if (p.billedOn !== null && p.billedOn !== invoiceId) {
      throw new HttpError(400, `Pickup ${p.cNoteNumber} is already on another invoice.`);
    }
  }
  return { clientId, taxRate, items };
}

// Total received against each invoice (payments linked to it).
function receivedByInvoice() {
  return new Map(db.all('SELECT invoiceId, SUM(amount) AS total FROM "Payment" WHERE invoiceId IS NOT NULL GROUP BY invoiceId')
    .map((r) => [r.invoiceId, round2(r.total)]));
}

function withPaymentStatus(invoice, received) {
  const got = received.get(invoice.id) || 0;
  const status = got >= invoice.grandTotal - 0.005 ? 'paid' : got > 0 ? 'part' : 'unpaid';
  return { ...invoice, received: got, balance: round2(Math.max(invoice.grandTotal - got, 0)), status };
}

function insertInvoiceItems(invoiceId, items) {
  for (const item of items) {
    // Save the user's per-pickup amount overrides
    db.run('UPDATE "Pickup" SET amount = ?, updatedAt = ? WHERE id = ?', item.amount, Date.now(), item.pickupId);
    db.run('INSERT INTO "InvoiceItem" (invoiceId, pickupId) VALUES (?, ?)', invoiceId, item.pickupId);
  }
}

// Today's date range for pickups. Pickup dates are stored as midnight UTC of
// the chosen calendar day, so compare against the server's local calendar day.
function todayRange() {
  const now = new Date();
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return [start, start + 24 * 60 * 60 * 1000];
}

// ---------------------------------------------------------------------------
// Health (used to detect an already-running copy of the app)
// ---------------------------------------------------------------------------

app.get('/api/health', (req, res) => {
  res.json({ app: 'billing-software', ok: true });
});

// Where the data lives, shown in Settings so the user knows what to back up.
app.get('/api/about', (req, res) => {
  res.json({ dataFile: DB_FILE, backupFolder: BACKUP_DIR, backupsKept: BACKUPS_TO_KEEP });
});

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

app.get('/api/dashboard', (req, res) => {
  const [start, end] = todayRange();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const clients = db.all('SELECT * FROM "Client"');
  const clientsById = byId(clients);
  const received = receivedByInvoice();
  const invoices = db.all('SELECT * FROM "Invoice"').map((inv) => withPaymentStatus(inv, received));

  const billedBy = new Map();
  for (const inv of invoices) billedBy.set(inv.clientId, (billedBy.get(inv.clientId) || 0) + inv.grandTotal);
  const paidBy = new Map(db.all('SELECT clientId, SUM(amount) AS total FROM "Payment" GROUP BY clientId')
    .map((r) => [r.clientId, r.total]));

  // What each client still owes: everything billed minus everything paid
  // (payments not linked to an invoice count too).
  const owing = clients
    .map((c) => {
      const unpaid = invoices.filter((inv) => inv.clientId === c.id && inv.status !== 'paid');
      const oldest = unpaid.reduce((min, inv) => Math.min(min, new Date(inv.date).getTime()), Infinity);
      return {
        clientId: c.id,
        name: c.name,
        amount: round2((billedBy.get(c.id) || 0) - (paidBy.get(c.id) || 0)),
        unpaidInvoices: unpaid.length,
        oldestDays: Number.isFinite(oldest) ? Math.floor((Date.now() - oldest) / 86400000) : null
      };
    })
    .filter((o) => o.amount > 0.005)
    .sort((a, b) => b.amount - a.amount);

  const revenue = round2(invoices.reduce((sum, inv) => sum + inv.grandTotal, 0));
  // Sum of what each client owes. One client's advance must not reduce what
  // the others owe, so clients in credit are left out.
  const pending = round2(owing.reduce((sum, o) => sum + o.amount, 0));
  const todayPickups = db.get('SELECT COUNT(*) AS n FROM "Pickup" WHERE date >= ? AND date < ?', start, end).n;
  const todayUnbilled = db.get(
    `SELECT COUNT(*) AS n FROM "Pickup" p LEFT JOIN "InvoiceItem" ii ON ii.pickupId = p.id
     WHERE p.date >= ? AND p.date < ? AND ii.id IS NULL`,
    start, end
  ).n;
  const recentActivity = db.all('SELECT * FROM "Pickup" ORDER BY createdAt DESC, id DESC LIMIT 6')
    .map((p) => ({ ...p, client: clientsById.get(p.clientId) || null }));

  res.json({
    revenue,
    invoiceCount: invoices.length,
    pendingPayments: pending,
    owing,
    todayPickups,
    todayUnbilled,
    clients: clients.length,
    clientsThisMonth: db.get('SELECT COUNT(*) AS n FROM "Client" WHERE createdAt >= ?', monthStart).n,
    recentActivity
  });
});

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

app.get('/api/clients', (req, res) => {
  res.json(db.all('SELECT * FROM "Client" ORDER BY createdAt DESC, id DESC'));
});

app.post('/api/clients', (req, res) => {
  const data = parseClient(req.body);
  const clientCode = optionalString(req.body.clientCode)?.toUpperCase() || nextSequence('Client', 'clientCode', 'CLI-');
  const now = Date.now();
  const { lastInsertRowid } = db.run(
    'INSERT INTO "Client" (clientCode, name, address, phone, email, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
    clientCode, data.name, data.address, data.phone, data.email, now, now
  );
  res.json(db.get('SELECT * FROM "Client" WHERE id = ?', lastInsertRowid));
});

app.put('/api/clients/:id', (req, res) => {
  const id = idParam(req);
  const data = parseClient(req.body);
  const { changes } = db.run(
    'UPDATE "Client" SET name = ?, address = ?, phone = ?, email = ?, updatedAt = ? WHERE id = ?',
    data.name, data.address, data.phone, data.email, Date.now(), id
  );
  if (!changes) throw new HttpError(404, 'Client not found.');
  res.json(db.get('SELECT * FROM "Client" WHERE id = ?', id));
});

app.delete('/api/clients/:id', (req, res) => {
  // Their rates, pickups, invoices and payments are deleted with them.
  const { changes } = db.run('DELETE FROM "Client" WHERE id = ?', idParam(req));
  if (!changes) throw new HttpError(404, 'Client not found.');
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Rates
// ---------------------------------------------------------------------------

app.get('/api/rates', (req, res) => {
  const clientsById = byId(db.all('SELECT * FROM "Client"'));
  res.json(db.all('SELECT * FROM "RateSlab" ORDER BY id')
    .map((r) => ({ ...r, client: clientsById.get(r.clientId) || null })));
});

function saveRate(id, data) {
  const now = Date.now();
  if (id === null) {
    const { lastInsertRowid } = db.run(
      `INSERT INTO "RateSlab" (clientId, state, minWeight, maxWeight, pricePerKg, isFlatRate, flatPrice, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      data.clientId, data.state, data.minWeight, data.maxWeight, data.pricePerKg, data.isFlatRate ? 1 : 0, data.flatPrice, now, now
    );
    return lastInsertRowid;
  }
  const { changes } = db.run(
    `UPDATE "RateSlab" SET clientId = ?, state = ?, minWeight = ?, maxWeight = ?, pricePerKg = ?, isFlatRate = ?, flatPrice = ?, updatedAt = ?
     WHERE id = ?`,
    data.clientId, data.state, data.minWeight, data.maxWeight, data.pricePerKg, data.isFlatRate ? 1 : 0, data.flatPrice, now, id
  );
  if (!changes) throw new HttpError(404, 'Rate slab not found.');
  return id;
}

app.post('/api/rates', (req, res) => {
  const id = saveRate(null, parseRate(req.body));
  res.json(db.get('SELECT * FROM "RateSlab" WHERE id = ?', id));
});

app.put('/api/rates/:id', (req, res) => {
  const id = saveRate(idParam(req), parseRate(req.body));
  res.json(db.get('SELECT * FROM "RateSlab" WHERE id = ?', id));
});

app.delete('/api/rates/:id', (req, res) => {
  const { changes } = db.run('DELETE FROM "RateSlab" WHERE id = ?', idParam(req));
  if (!changes) throw new HttpError(404, 'Rate slab not found.');
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Pickups
// ---------------------------------------------------------------------------

app.get('/api/pickups', (req, res) => {
  const clientsById = byId(db.all('SELECT * FROM "Client"'));
  const numbers = new Map(db.all('SELECT id, invoiceNumber FROM "Invoice"').map((i) => [i.id, i.invoiceNumber]));
  const itemsByPickup = new Map(db.all('SELECT * FROM "InvoiceItem"')
    .map((i) => [i.pickupId, { ...i, invoiceNumber: numbers.get(i.invoiceId) || null }]));
  res.json(db.all('SELECT * FROM "Pickup" ORDER BY date DESC, id DESC').map((p) => ({
    ...p,
    client: clientsById.get(p.clientId) || null,
    invoiceItem: itemsByPickup.get(p.id) || null
  })));
});

app.get('/api/pickups/unbilled/:clientId', (req, res) => {
  const clientId = toInt(req.params.clientId, 'Client');
  const invoiceId = isBlank(req.query.invoiceId) ? null : toInt(req.query.invoiceId, 'Invoice');
  res.json(db.all(
    `SELECT p.* FROM "Pickup" p LEFT JOIN "InvoiceItem" ii ON ii.pickupId = p.id
     WHERE p.clientId = ? AND (ii.id IS NULL OR ii.invoiceId = ?)
     ORDER BY p.date DESC, p.id DESC`,
    clientId, invoiceId
  ));
});

app.post('/api/pickups', (req, res) => {
  const d = parsePickup(req.body);
  const now = Date.now();
  const { lastInsertRowid } = db.run(
    `INSERT INTO "Pickup" (date, clientId, cNoteNumber, destinationState, destinationCity, pcs, weight, amount, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    d.date, d.clientId, d.cNoteNumber, d.destinationState, d.destinationCity, d.pcs, d.weight, d.amount, now, now
  );
  res.json(db.get('SELECT * FROM "Pickup" WHERE id = ?', lastInsertRowid));
});

app.put('/api/pickups/:id', (req, res) => {
  const pickupId = idParam(req);
  const d = parsePickup(req.body);

  const pickup = db.transaction(() => {
    const existing = mustExist(db.get('SELECT * FROM "Pickup" WHERE id = ?', pickupId), 'Pickup');
    const item = db.get('SELECT * FROM "InvoiceItem" WHERE pickupId = ?', pickupId);
    if (item && existing.clientId !== d.clientId) {
      throw new HttpError(400, 'This pickup is already invoiced. Remove it from its invoice before changing the client.');
    }
    db.run(
      `UPDATE "Pickup" SET date = ?, clientId = ?, cNoteNumber = ?, destinationState = ?, destinationCity = ?, pcs = ?, weight = ?, amount = ?, updatedAt = ?
       WHERE id = ?`,
      d.date, d.clientId, d.cNoteNumber, d.destinationState, d.destinationCity, d.pcs, d.weight, d.amount, Date.now(), pickupId
    );
    if (item) recalculateInvoice(item.invoiceId);
    return db.get('SELECT * FROM "Pickup" WHERE id = ?', pickupId);
  });

  res.json(pickup);
});

app.delete('/api/pickups/:id', (req, res) => {
  const pickupId = idParam(req);
  db.transaction(() => {
    const item = db.get('SELECT * FROM "InvoiceItem" WHERE pickupId = ?', pickupId);
    db.run('DELETE FROM "InvoiceItem" WHERE pickupId = ?', pickupId);
    const { changes } = db.run('DELETE FROM "Pickup" WHERE id = ?', pickupId);
    if (!changes) throw new HttpError(404, 'Pickup not found.');
    if (item) recalculateInvoice(item.invoiceId);
  });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

app.get('/api/invoices', (req, res) => {
  const clientsById = byId(db.all('SELECT * FROM "Client"'));
  const received = receivedByInvoice();
  const counts = new Map(db.all('SELECT invoiceId, COUNT(*) AS n FROM "InvoiceItem" GROUP BY invoiceId')
    .map((r) => [r.invoiceId, r.n]));
  res.json(db.all('SELECT * FROM "Invoice" ORDER BY createdAt DESC, id DESC').map((inv) => ({
    ...withPaymentStatus(inv, received),
    pickupCount: counts.get(inv.id) || 0,
    client: clientsById.get(inv.clientId) || null
  })));
});

app.get('/api/invoices/:id', (req, res) => {
  const invoice = mustExist(db.get('SELECT * FROM "Invoice" WHERE id = ?', idParam(req)), 'Invoice');
  const items = db.all('SELECT * FROM "InvoiceItem" WHERE invoiceId = ? ORDER BY id', invoice.id).map((item) => ({
    ...item,
    pickup: db.get('SELECT * FROM "Pickup" WHERE id = ?', item.pickupId)
  }));
  res.json({
    ...withPaymentStatus(invoice, receivedByInvoice()),
    taxRate: invoiceTaxRate(invoice),
    client: db.get('SELECT * FROM "Client" WHERE id = ?', invoice.clientId),
    items
  });
});

app.post('/api/invoices', (req, res) => {
  const invoice = db.transaction(() => {
    const { clientId, taxRate, items } = parseInvoice(req.body);
    const invoiceNumber = nextSequence('Invoice', 'invoiceNumber', `INV-${new Date().getFullYear()}-`);
    const t = invoiceTotals(items.map((i) => i.amount), taxRate);
    const now = Date.now();
    const { lastInsertRowid } = db.run(
      `INSERT INTO "Invoice" (invoiceNumber, date, clientId, subtotal, tax, taxRate, grandTotal, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      invoiceNumber, now, clientId, t.subtotal, t.tax, taxRate, t.grandTotal, now, now
    );
    insertInvoiceItems(lastInsertRowid, items);
    return db.get('SELECT * FROM "Invoice" WHERE id = ?', lastInsertRowid);
  });
  res.json(invoice);
});

app.put('/api/invoices/:id', (req, res) => {
  const invoiceId = idParam(req);

  const invoice = db.transaction(() => {
    const existing = mustExist(db.get('SELECT * FROM "Invoice" WHERE id = ?', invoiceId), 'Invoice');
    const { clientId, taxRate, items } = parseInvoice(req.body, invoiceId);
    const payments = db.get('SELECT COUNT(*) AS n FROM "Payment" WHERE invoiceId = ?', invoiceId).n;
    if (clientId !== existing.clientId && payments > 0) {
      throw new HttpError(400, 'This invoice has payments recorded against it, so its client cannot be changed.');
    }

    const t = invoiceTotals(items.map((i) => i.amount), taxRate);
    db.run('DELETE FROM "InvoiceItem" WHERE invoiceId = ?', invoiceId);
    db.run(
      'UPDATE "Invoice" SET clientId = ?, subtotal = ?, tax = ?, taxRate = ?, grandTotal = ?, updatedAt = ? WHERE id = ?',
      clientId, t.subtotal, t.tax, taxRate, t.grandTotal, Date.now(), invoiceId
    );
    insertInvoiceItems(invoiceId, items);
    return db.get('SELECT * FROM "Invoice" WHERE id = ?', invoiceId);
  });
  res.json(invoice);
});

app.delete('/api/invoices/:id', (req, res) => {
  const invoiceId = idParam(req);
  db.transaction(() => {
    // Keep payments made against this invoice as general payments. Done here
    // as well as in the table definition, because databases made by older
    // versions delete them instead.
    db.run('UPDATE "Payment" SET invoiceId = NULL WHERE invoiceId = ?', invoiceId);
    db.run('DELETE FROM "InvoiceItem" WHERE invoiceId = ?', invoiceId);
    const { changes } = db.run('DELETE FROM "Invoice" WHERE id = ?', invoiceId);
    if (!changes) throw new HttpError(404, 'Invoice not found.');
  });
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

app.get('/api/payments', (req, res) => {
  const clientsById = byId(db.all('SELECT * FROM "Client"'));
  const invoicesById = byId(db.all('SELECT * FROM "Invoice"'));
  res.json(db.all('SELECT * FROM "Payment" ORDER BY date DESC, id DESC').map((p) => ({
    ...p,
    client: clientsById.get(p.clientId) || null,
    invoice: p.invoiceId ? invoicesById.get(p.invoiceId) || null : null
  })));
});

app.post('/api/payments', (req, res) => {
  const clientId = toInt(req.body.clientId, 'Client');
  const invoiceId = isBlank(req.body.invoiceId) ? null : toInt(req.body.invoiceId, 'Invoice');

  if (invoiceId) {
    const invoice = db.get('SELECT * FROM "Invoice" WHERE id = ?', invoiceId);
    if (!invoice) throw new HttpError(400, 'The selected invoice no longer exists.');
    if (invoice.clientId !== clientId) throw new HttpError(400, 'The selected invoice belongs to a different client.');
  }

  const amount = toNumber(req.body.amount, 'Amount', { greaterThan: 0 });
  const mode = requiredString(req.body.mode, 'Mode');
  const date = isBlank(req.body.date) ? Date.now() : toDate(req.body.date, 'Date');
  const { lastInsertRowid } = db.run(
    'INSERT INTO "Payment" (clientId, invoiceId, amount, mode, date, createdAt) VALUES (?, ?, ?, ?, ?, ?)',
    clientId, invoiceId, amount, mode, date, Date.now()
  );
  res.json(db.get('SELECT * FROM "Payment" WHERE id = ?', lastInsertRowid));
});

app.delete('/api/payments/:id', (req, res) => {
  const { changes } = db.run('DELETE FROM "Payment" WHERE id = ?', idParam(req));
  if (!changes) throw new HttpError(404, 'Payment not found.');
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function getSettings() {
  let settings = db.get('SELECT * FROM "Settings" ORDER BY id LIMIT 1');
  if (!settings) {
    const { lastInsertRowid } = db.run('INSERT INTO "Settings" (updatedAt) VALUES (?)', Date.now());
    settings = db.get('SELECT * FROM "Settings" WHERE id = ?', lastInsertRowid);
  }
  return settings;
}

app.get('/api/settings', (req, res) => {
  res.json(getSettings());
});

app.put('/api/settings', (req, res) => {
  const companyName = requiredString(req.body.companyName, 'Company name');
  const address = optionalString(req.body.address);
  const taxRate = toNumber(req.body.taxRate, 'Tax rate', { min: 0 });
  const { id } = getSettings();
  db.run(
    'UPDATE "Settings" SET companyName = ?, address = ?, taxRate = ?, updatedAt = ? WHERE id = ?',
    companyName, address, taxRate, Date.now(), id
  );
  res.json(db.get('SELECT * FROM "Settings" WHERE id = ?', id));
});

// ---------------------------------------------------------------------------
// Frontend (the built app), errors
// ---------------------------------------------------------------------------

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

if (STATIC_DIR) {
  app.use(express.static(STATIC_DIR));
  // Let the app handle its own page addresses (e.g. /invoices/3)
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(STATIC_DIR, 'index.html'));
  });
}

const UNIQUE_FIELD_MESSAGES = {
  'Pickup.cNoteNumber': 'C-Note Number already exists. Please use a unique C-Note Number.',
  'Client.clientCode': 'That client code is already in use.',
  'Invoice.invoiceNumber': 'That invoice number is already in use. Please try again.',
  'InvoiceItem.pickupId': 'One of the selected pickups is already on another invoice.'
};

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON.' });
  }
  const message = String(err.message || '');
  if (message.includes('UNIQUE constraint failed')) {
    const field = Object.keys(UNIQUE_FIELD_MESSAGES).find((f) => message.includes(f));
    return res.status(409).json({ error: UNIQUE_FIELD_MESSAGES[field] || 'A record with these details already exists.' });
  }
  if (message.includes('FOREIGN KEY constraint failed')) {
    return res.status(400).json({ error: 'A linked record (such as the client) does not exist.' });
  }
  console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err);
  res.status(500).json({ error: 'Internal server error.' });
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

function openBrowser(url) {
  const [command, args] = process.platform === 'win32' ? ['explorer.exe', [url]]
    : process.platform === 'darwin' ? ['open', [url]]
      : ['xdg-open', [url]];
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Opening the browser is a convenience; the address is printed anyway.
  }
}

async function isOurAppRunningOn(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
    return (await res.json()).app === 'billing-software';
  } catch {
    return false;
  }
}

function start(port, attemptsLeft = 20) {
  const server = http.createServer(app);
  server.once('listening', () => {
    const url = `http://localhost:${port}`;
    dailyBackup();
    console.log('');
    console.log(`  Billing Software is running at ${url}`);
    console.log(`  Data file: ${DB_FILE}`);
    console.log('');
    if (OPEN_BROWSER) {
      console.log('  Keep this window open while you use the app. Close it to stop.');
      openBrowser(url);
    }
  });

  server.once('error', async (err) => {
    if (err.code !== 'EADDRINUSE') throw err;
    if (await isOurAppRunningOn(port)) {
      // Already running (e.g. double-clicked twice): just open it.
      console.log(`Billing Software is already running at http://localhost:${port}`);
      if (OPEN_BROWSER) openBrowser(`http://localhost:${port}`);
      db.close();
      process.exit(0);
    }
    if (attemptsLeft <= 0) {
      console.error(`Could not find a free port near ${PORT}.`);
      process.exit(1);
    }
    start(port + 1, attemptsLeft - 1);
  });

  server.listen(port, HOST);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    db.close();
    process.exit(0);
  });
}

start(PORT);
