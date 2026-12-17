// Opens the app filled with sample data, to try it out or show it to someone.
//
//   npm run demo           start the demo (sample data is created the first time)
//   npm run demo -- --reset   throw away the demo data and start fresh
//
// The demo keeps its own data in backend/demo-data/, separate from your real
// data in backend/data/, and runs on port 5050 so it can run next to the app.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendDir = path.join(backendDir, '..', 'frontend');
const dataDir = path.join(backendDir, 'demo-data');
const PORT = 5050;
const API = `http://localhost:${PORT}/api`;

if (process.argv.includes('--reset')) fs.rmSync(dataDir, { recursive: true, force: true });
const fresh = !fs.existsSync(path.join(dataDir, 'billing.db'));

// The backend serves the built web pages; build them once if needed.
if (!fs.existsSync(path.join(frontendDir, 'dist', 'index.html'))) {
  console.log('Building the web pages first (one time)...');
  const result = spawnSync('npm', ['run', 'build'], { cwd: frontendDir, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) {
    console.error('\nCould not build the web pages. Run "npm install" in the frontend folder, then try again.');
    process.exit(1);
  }
}

const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(backendDir, 'server.js')], {
  stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, DB_PATH: path.join(dataDir, 'billing.db'), OPEN_BROWSER: fresh ? '' : '1' }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));

if (fresh) {
  await waitForServer();
  await seed();
  console.log('  Sample data added. Opening the demo...\n');
  const [command, args] = process.platform === 'win32' ? ['explorer.exe', [`http://localhost:${PORT}`]]
    : process.platform === 'darwin' ? ['open', [`http://localhost:${PORT}`]]
      : ['xdg-open', [`http://localhost:${PORT}`]];
  spawn(command, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${API}/health`)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('The demo server did not start.');
}

async function call(method, route, body) {
  const res = await fetch(API + route, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${route}: ${json.error}`);
  return json;
}

// Calendar date `daysAgo` days before today, as YYYY-MM-DD.
function day(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Sample data only: these businesses and numbers are made up.
async function seed() {
  await call('PUT', '/settings', {
    companyName: 'Demo Courier Co.',
    address: '14 Transport Nagar\nJaipur, Rajasthan 302003',
    taxRate: 18
  });

  const clients = [];
  for (const [name, address, phone] of [
    ['Sharma Traders', 'M.I. Road, Jaipur', '98290 11223'],
    ['Mehta Exports', 'Andheri East, Mumbai', '98200 44556'],
    ['Kapoor Textiles', 'Ring Road, Surat', '98250 77889'],
    ['Anand Pharma', 'Guindy, Chennai', '98400 99001'],
    ['Gupta & Sons', 'Karol Bagh, New Delhi', '98110 22334']
  ]) clients.push(await call('POST', '/clients', { name, address, phone }));

  const destinations = [
    ['Rajasthan', 'Jaipur'], ['Maharashtra', 'Pune'], ['Gujarat', 'Surat'],
    ['Tamil Nadu', 'Chennai'], ['Delhi', 'New Delhi'], ['Uttar Pradesh', 'Lucknow']
  ];
  for (const client of clients.slice(0, 4)) {
    for (const [i, [state]] of destinations.entries()) {
      await call('POST', '/rates', { clientId: client.id, state, minWeight: 0, maxWeight: 10, pricePerKg: 40 + i * 4 });
      await call('POST', '/rates', { clientId: client.id, state, minWeight: 10.01, maxWeight: 50, pricePerKg: 34 + i * 4 });
    }
  }
  await call('POST', '/rates', { clientId: clients[4].id, state: 'Delhi', isFlatRate: true, flatPrice: 150 });

  const weights = [1.5, 3, 4.5, 7, 12.5, 2, 0.5, 9];
  const pickups = [];
  for (let i = 0; i < 30; i++) {
    const client = clients[i % clients.length];
    const [state, city] = destinations[(i * 7) % destinations.length];
    const weight = weights[i % weights.length];
    const rate = 40 + ((i * 7) % destinations.length) * 4 - (weight > 10 ? 6 : 0);
    pickups.push(await call('POST', '/pickups', {
      date: day(Math.floor(i / 3)),
      clientId: client.id,
      cNoteNumber: `TW${284100 + i}`,
      destinationState: state,
      destinationCity: city,
      pcs: 1 + (i % 3),
      weight,
      amount: client === clients[4] && state === 'Delhi' ? 150 : Math.round(weight * rate * 100) / 100
    }));
  }

  // Bill everything older than the last three days, one invoice per client
  const invoices = [];
  for (const client of clients) {
    const items = pickups
      .filter((p, i) => p.clientId === client.id && i >= 9)
      .map((p) => ({ pickupId: p.id, amount: p.amount }));
    if (items.length) invoices.push(await call('POST', '/invoices', { clientId: client.id, taxRate: 18, items }));
  }

  // One paid in full, one part paid, one advance payment on account
  await call('POST', '/payments', { clientId: invoices[0].clientId, invoiceId: invoices[0].id, amount: invoices[0].grandTotal, mode: 'Online/UPI', date: day(1) });
  await call('POST', '/payments', { clientId: invoices[1].clientId, invoiceId: invoices[1].id, amount: Math.round(invoices[1].grandTotal / 2), mode: 'Cheque', date: day(2) });
  await call('POST', '/payments', { clientId: clients[4].id, amount: 500, mode: 'Cash', date: day(3) });
}
