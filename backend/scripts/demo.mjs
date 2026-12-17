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
import { seedDemoData } from '../core/demo-data.mjs';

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
  await seedDemoData(call);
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
