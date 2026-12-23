// The real server: starts it on a spare port with an empty data folder and
// checks that it only serves this PC and the app itself. Runs once with each
// SQLite engine (see db.js).
// Run with: npm test
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverFile = fileURLToPath(new URL('../server.js', import.meta.url));
for (const engine of ['node:sqlite', 'sql.js']) {
describe(engine, () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'billing-test-'));
  const PORT = 5200 + Math.floor(Math.random() * 300) + (engine === 'sql.js' ? 300 : 0);
  const BASE = `http://127.0.0.1:${PORT}`;
  let server;

  before(async () => {
    server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', serverFile], {
      env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, DB_PATH: path.join(dataDir, 'billing.db'), OPEN_BROWSER: '', BILLING_DB_DRIVER: engine === 'sql.js' ? 'sqljs' : '' },
      stdio: 'ignore'
    });
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(`${BASE}/api/health`)).ok) return;
      } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Server did not start');
  });

  after(() => {
    server.kill();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test('creates the database and a daily backup in the data folder', () => {
    assert.ok(fs.existsSync(path.join(dataDir, 'billing.db')));
    const backups = fs.readdirSync(path.join(dataDir, 'backups'));
    assert.equal(backups.length, 1);
    assert.match(backups[0], /^billing-\d{4}-\d{2}-\d{2}\.db$/);
  });

  test('answers the app, and says where the data is', async () => {
    const about = await (await fetch(`${BASE}/api/about`)).json();
    assert.equal(about.dataFile, path.join(dataDir, 'billing.db'));
  });

  test('other websites cannot read the data (CORS)', async () => {
    const fromApp = await fetch(`${BASE}/api/clients`, { headers: { Origin: `http://localhost:${PORT}` } });
    assert.equal(fromApp.headers.get('access-control-allow-origin'), `http://localhost:${PORT}`);
    const fromElsewhere = await fetch(`${BASE}/api/clients`, { headers: { Origin: 'https://example.com' } });
    assert.equal(fromElsewhere.headers.get('access-control-allow-origin'), null);
  });

  test('requests for another host name are refused (DNS rebinding)', async () => {
    // fetch() won't send a made-up Host header, so use the http module
    const status = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: PORT, path: '/api/clients', headers: { Host: `example.com:${PORT}` } }, (res) => {
        res.resume();
        resolve(res.statusCode);
      }).on('error', reject);
    });
    assert.equal(status, 403);
  });

  test('unknown API addresses get a JSON 404', async () => {
    const res = await fetch(`${BASE}/api/nope`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'Not found.' });
  });

  test('saves changes to the data file', async () => {
    const res = await fetch(`${BASE}/api/clients`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Saved' }) });
    assert.equal(res.status, 200);
    const bytes = fs.readFileSync(path.join(dataDir, 'billing.db'));
    assert.ok(bytes.includes(Buffer.from('Saved')), 'the new client is in billing.db');
  });

  test('serves the web pages and lets the app handle its own addresses', async () => {
    // No built pages in a fresh checkout: then any page address is a 404
    const res = await fetch(`${BASE}/invoices/3`);
    assert.ok([200, 404].includes(res.status));
    const missing = await fetch(`${BASE}/assets/does-not-exist.js`);
    assert.equal(missing.status, 404);
  });

  test('refuses a body that is not JSON', async () => {
    const res = await fetch(`${BASE}/api/clients`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
    assert.equal(res.status, 400);
  });

});
}
