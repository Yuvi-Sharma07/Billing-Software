// Local SQLite database, using the SQLite engine built into Node.js
// (node:sqlite, Node 22.13 or newer). No database server or native add-on is
// needed, so the app runs from a plain folder on any PC.
//
// The tables and storage format match the files the earlier Prisma-based
// version created (dates as milliseconds, booleans as 0/1), so an existing
// dev.db / billing.db can be used as-is.
const fs = require('node:fs');
const path = require('node:path');

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  console.error(`This app needs Node.js 22.13 or newer (you have ${process.version}).`);
  process.exit(1);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS "Client" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clientCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE TABLE IF NOT EXISTS "RateSlab" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clientId" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "minWeight" REAL NOT NULL DEFAULT 0,
    "maxWeight" REAL NOT NULL DEFAULT 0,
    "pricePerKg" REAL NOT NULL DEFAULT 0,
    "isFlatRate" BOOLEAN NOT NULL DEFAULT false,
    "flatPrice" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RateSlab_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "Pickup" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientId" INTEGER NOT NULL,
    "cNoteNumber" TEXT NOT NULL,
    "destinationState" TEXT NOT NULL,
    "destinationCity" TEXT NOT NULL,
    "pcs" INTEGER NOT NULL,
    "weight" REAL NOT NULL,
    "amount" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pickup_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "Invoice" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceNumber" TEXT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientId" INTEGER NOT NULL,
    "subtotal" REAL NOT NULL,
    "tax" REAL NOT NULL,
    "taxRate" REAL,
    "grandTotal" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Invoice_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "InvoiceItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "pickupId" INTEGER NOT NULL,
    CONSTRAINT "InvoiceItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoiceItem_pickupId_fkey" FOREIGN KEY ("pickupId") REFERENCES "Pickup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "Payment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clientId" INTEGER NOT NULL,
    "invoiceId" INTEGER,
    "amount" REAL NOT NULL,
    "mode" TEXT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "CNote" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Available',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE TABLE IF NOT EXISTS "Settings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyName" TEXT NOT NULL DEFAULT 'Trade World Courier',
    "address" TEXT,
    "taxRate" REAL NOT NULL DEFAULT 18,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "Client_clientCode_key" ON "Client"("clientCode");
CREATE UNIQUE INDEX IF NOT EXISTS "Pickup_cNoteNumber_key" ON "Pickup"("cNoteNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "Invoice_invoiceNumber_key" ON "Invoice"("invoiceNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "InvoiceItem_pickupId_key" ON "InvoiceItem"("pickupId");
CREATE UNIQUE INDEX IF NOT EXISTS "CNote_number_key" ON "CNote"("number");
`;

// Columns holding dates (stored as milliseconds) and booleans (stored as 0/1).
const DATE_COLUMNS = new Set(['date', 'createdAt', 'updatedAt']);
const BOOLEAN_COLUMNS = new Set(['isFlatRate']);

function toIso(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number') return new Date(value).toISOString();
  // SQLite CURRENT_TIMESTAMP text ("YYYY-MM-DD HH:MM:SS", UTC) or ISO text
  const text = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
}

// Converts a database row into the JSON shape the frontend expects.
function toRecord(row) {
  if (!row) return null;
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (DATE_COLUMNS.has(key)) out[key] = toIso(value);
    else if (BOOLEAN_COLUMNS.has(key)) out[key] = Boolean(value);
    else out[key] = value;
  }
  return out;
}

// Brings databases made by older versions up to date. Each step is safe to
// run more than once.
function migrate(db) {
  db.exec(SCHEMA);
  const invoiceColumns = db.prepare('PRAGMA table_info("Invoice")').all().map((c) => c.name);
  if (!invoiceColumns.includes('taxRate')) {
    db.exec('ALTER TABLE "Invoice" ADD COLUMN "taxRate" REAL');
  }
}

function openDatabase(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);

  const api = {
    file,
    raw: db,
    get: (sql, ...params) => toRecord(db.prepare(sql).get(...params)),
    all: (sql, ...params) => db.prepare(sql).all(...params).map(toRecord),
    run: (sql, ...params) => db.prepare(sql).run(...params),
    // Runs fn inside a transaction; everything is rolled back if it throws.
    transaction(fn) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    // Writes a consistent copy of the whole database to another file.
    backupTo(target) {
      db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    },
    close: () => db.close()
  };
  return api;
}

module.exports = { openDatabase };
