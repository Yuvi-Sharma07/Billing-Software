// Billing rules, run against the real API code and an in-memory database,
// once with each SQLite engine the app uses (see db.js).
// Run with: npm test
import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import initSqlJs from 'sql.js/dist/sql-asm.js';
import { createDatabase } from '../core/schema.mjs';
import { createApi } from '../core/router.mjs';
import { seedDemoData } from '../core/demo-data.mjs';

// The plain-JavaScript build, as the app uses on Node 12 (see db.js)
const { warn } = console;
console.warn = () => {}; // it prints a deprecation notice on start
const SQL = await initSqlJs();
console.warn = warn;

// Each engine gives a fresh in-memory database driver, and a save() that does
// what saving does in the app (sql.js writes a snapshot of the database).
const ENGINES = {
  'node:sqlite': () => {
    const sqlite = new DatabaseSync(':memory:');
    return {
      driver: {
        exec: (sql) => sqlite.exec(sql),
        getRaw: (sql, params = []) => sqlite.prepare(sql).get(...params),
        allRaw: (sql, params = []) => sqlite.prepare(sql).all(...params),
        runRaw: (sql, params = []) => sqlite.prepare(sql).run(...params)
      },
      save: () => {}
    };
  },
  'sql.js': () => {
    const sqlite = new SQL.Database();
    const rows = (sql, params) => {
      const statement = sqlite.prepare(sql);
      try {
        statement.bind(params);
        const out = [];
        while (statement.step()) out.push(statement.getAsObject());
        return out;
      } finally {
        statement.free();
      }
    };
    return {
      driver: {
        exec: (sql) => { sqlite.exec(sql); },
        getRaw: (sql, params = []) => rows(sql, params)[0],
        allRaw: (sql, params = []) => rows(sql, params),
        runRaw: (sql, params = []) => {
          sqlite.run(sql, params);
          return { changes: sqlite.getRowsModified(), lastInsertRowid: sqlite.exec('SELECT last_insert_rowid()')[0].values[0][0] };
        }
      },
      // As db.js and the live demo do: export, then make sure foreign keys are on
      save: () => { sqlite.export(); sqlite.exec('PRAGMA foreign_keys = ON;'); }
    };
  }
};

const TODAY = new Date().toISOString().slice(0, 10);
let api;
let save;

// Sends a request and returns { status, data }.
const send = (method, url, body) => api(method, url, body);

// Sends a request that must succeed and returns its data.
function ok(method, url, body) {
  const { status, data } = send(method, url, body);
  assert.equal(status, 200, `${method} ${url} failed: ${JSON.stringify(data)}`);
  return data;
}

const pickup = (cNoteNumber, clientId, amount, extra = {}) => ok('POST', '/api/pickups', {
  date: TODAY, clientId, cNoteNumber, destinationState: 'Delhi', destinationCity: 'New Delhi', pcs: 1, weight: 1, amount, ...extra
});
const invoice = (clientId, items, taxRate = 18) => send('POST', '/api/invoices', { clientId, taxRate, items });

for (const [engine, makeEngine] of Object.entries(ENGINES)) {
describe(engine, () => {
beforeEach(() => {
  const created = makeEngine();
  api = createApi(createDatabase(created.driver));
  save = created.save;
});

test('client codes are never reused after a delete', () => {
  ok('POST', '/api/clients', { name: 'A' });
  ok('POST', '/api/clients', { name: 'B' });
  ok('DELETE', '/api/clients/1');
  assert.equal(ok('POST', '/api/clients', { name: 'C' }).clientCode, 'CLI-0003');
});

test('invoice numbers are never reused after a delete', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  const [p1, p2, p3] = [pickup('A1', id, 100), pickup('A2', id, 200), pickup('A3', id, 300)];
  invoice(id, [{ pickupId: p1.id, amount: 100 }]);
  invoice(id, [{ pickupId: p2.id, amount: 200 }]);
  ok('DELETE', '/api/invoices/1');
  const third = invoice(id, [{ pickupId: p3.id, amount: 300 }]);
  assert.equal(third.data.invoiceNumber, `INV-${new Date().getFullYear()}-0003`);
});

test('a duplicate C-Note number is refused with a clear message', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  pickup('TW1', id, 100);
  const res = send('POST', '/api/pickups', { date: TODAY, clientId: id, cNoteNumber: 'tw1', destinationState: 'Delhi', destinationCity: 'New Delhi', pcs: 1, weight: 1, amount: 5 });
  assert.equal(res.status, 409);
  assert.match(res.data.error, /C-Note Number already exists/);
});

test('invoices total the pick-ups with tax, rounded to paise', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  const a = pickup('A1', id, 120);
  const b = pickup('A2', id, 48.5);
  const inv = invoice(id, [{ pickupId: a.id, amount: 120 }, { pickupId: b.id, amount: 48.5 }]).data;
  assert.deepEqual([inv.subtotal, inv.tax, inv.grandTotal], [168.5, 30.33, 198.83]);
});

test('a failed invoice changes nothing (all-or-nothing)', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  const a = pickup('A1', id, 100);
  const b = pickup('A2', id, 200);
  invoice(id, [{ pickupId: b.id, amount: 200 }]);
  const res = invoice(id, [{ pickupId: a.id, amount: 999 }, { pickupId: b.id, amount: 5 }]);
  assert.equal(res.status, 400);
  assert.match(res.data.error, /already on another invoice/);
  assert.equal(ok('GET', `/api/pickups/unbilled/${id}`)[0].amount, 100);
});

test("a client's pick-ups can't be billed to another client", () => {
  const a = ok('POST', '/api/clients', { name: 'A' });
  const b = ok('POST', '/api/clients', { name: 'B' });
  const p = pickup('A1', a.id, 100);
  const res = invoice(b.id, [{ pickupId: p.id, amount: 100 }]);
  assert.equal(res.status, 400);
  assert.match(res.data.error, /different client/);
});

test('payments are kept when their invoice is deleted', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  const p = pickup('A1', id, 100);
  const inv = invoice(id, [{ pickupId: p.id, amount: 100 }]).data;
  ok('POST', '/api/payments', { clientId: id, invoiceId: inv.id, amount: 118, mode: 'Cash', date: TODAY });
  ok('DELETE', `/api/invoices/${inv.id}`);
  const payments = ok('GET', '/api/payments');
  assert.equal(payments.length, 1);
  assert.equal(payments[0].invoiceId, null);
});

test('editing or deleting a billed pick-up re-totals its invoice', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  const a = pickup('A1', id, 100);
  const b = pickup('A2', id, 300);
  const inv = invoice(id, [{ pickupId: a.id, amount: 100 }, { pickupId: b.id, amount: 300 }]).data;
  assert.equal(inv.grandTotal, 472);

  ok('PUT', `/api/pickups/${a.id}`, { date: TODAY, clientId: id, cNoteNumber: 'A1', destinationState: 'Delhi', destinationCity: 'New Delhi', pcs: 1, weight: 1, amount: 150 });
  assert.equal(ok('GET', `/api/invoices/${inv.id}`).grandTotal, 531);

  ok('DELETE', `/api/pickups/${b.id}`);
  assert.equal(ok('GET', `/api/invoices/${inv.id}`).grandTotal, 177);
});

test('a billed pick-up cannot be moved to another client', () => {
  const a = ok('POST', '/api/clients', { name: 'A' });
  const b = ok('POST', '/api/clients', { name: 'B' });
  const p = pickup('A1', a.id, 100);
  invoice(a.id, [{ pickupId: p.id, amount: 100 }]);
  const res = send('PUT', `/api/pickups/${p.id}`, { date: TODAY, clientId: b.id, cNoteNumber: 'A1', destinationState: 'Delhi', destinationCity: 'New Delhi', pcs: 1, weight: 1, amount: 100 });
  assert.equal(res.status, 400);
});

test('invoice status follows payments: unpaid, part paid, paid, and back', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  const p = pickup('A1', id, 100);
  const inv = invoice(id, [{ pickupId: p.id, amount: 100 }]).data;
  const status = () => ok('GET', '/api/invoices')[0];
  assert.equal(status().status, 'unpaid');
  const part = ok('POST', '/api/payments', { clientId: id, invoiceId: inv.id, amount: 18, mode: 'Cash', date: TODAY });
  assert.deepEqual([status().status, status().balance], ['part', 100]);
  ok('POST', '/api/payments', { clientId: id, invoiceId: inv.id, amount: 100, mode: 'Cash', date: TODAY });
  assert.equal(status().status, 'paid');
  ok('DELETE', `/api/payments/${part.id}`);
  assert.equal(status().status, 'part');
});

test("one client's advance doesn't reduce what other clients owe", () => {
  const a = ok('POST', '/api/clients', { name: 'A' });
  const b = ok('POST', '/api/clients', { name: 'B' });
  const pa = pickup('A1', a.id, 100);
  invoice(a.id, [{ pickupId: pa.id, amount: 100 }]);
  ok('POST', '/api/payments', { clientId: b.id, amount: 500, mode: 'Cash', date: TODAY }); // B pays in advance
  const dashboard = ok('GET', '/api/dashboard');
  assert.equal(dashboard.pendingPayments, 118);
  assert.deepEqual(dashboard.owing.map((o) => o.name), ['A']);
});

test('bad input gets a clear 400 or 404, never a crash', () => {
  assert.equal(send('PUT', '/api/settings', { companyName: 'X', taxRate: null }).status, 400);
  assert.equal(send('POST', '/api/rates', { clientId: 1, state: 'Delhi', minWeight: 5, maxWeight: 1, pricePerKg: 10 }).status, 400);
  assert.equal(send('GET', '/api/invoices/abc').status, 400);
  assert.equal(send('GET', '/api/invoices/999').status, 404);
  assert.equal(send('DELETE', '/api/payments/999').status, 404);
  assert.equal(send('POST', '/api/clients', { name: '  ' }).status, 400);
});

test('the demo data loads and adds up', async () => {
  await seedDemoData(async (method, url, body) => ok(method, `/api${url}`, body));
  const dashboard = ok('GET', '/api/dashboard');
  assert.equal(dashboard.clients, 5);
  assert.equal(dashboard.invoiceCount, 5);
  const owedTotal = dashboard.owing.reduce((sum, o) => sum + o.amount, 0);
  assert.ok(Math.abs(owedTotal - dashboard.pendingPayments) < 0.01, 'outstanding equals the sum of what each client owes');
  const statuses = ok('GET', '/api/invoices').map((i) => i.status).sort();
  assert.deepEqual(statuses, ['paid', 'part', 'unpaid', 'unpaid', 'unpaid']);
});

test('deleting a client removes their records, also after saving', () => {
  const { id } = ok('POST', '/api/clients', { name: 'A' });
  const p = pickup('A1', id, 100);
  invoice(id, [{ pickupId: p.id, amount: 100 }]);
  ok('POST', '/api/payments', { clientId: id, amount: 50, mode: 'Cash', date: TODAY });
  save();
  ok('DELETE', `/api/clients/${id}`);
  assert.equal(ok('GET', '/api/pickups').length, 0);
  assert.equal(ok('GET', '/api/invoices').length, 0);
  assert.equal(ok('GET', '/api/payments').length, 0);
});
});
}
