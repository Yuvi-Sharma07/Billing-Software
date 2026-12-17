require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const express = require('express');
const cors = require('cors');
const { openDatabase } = require('./db');
const { registerRoutes, errorResponse } = require('./core/routes.mjs');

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
// The billing API (shared with the live demo; see core/routes.mjs)
// ---------------------------------------------------------------------------

registerRoutes(app, db);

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

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const { status, body, unexpected } = errorResponse(err);
  if (unexpected) console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err);
  res.status(status).json(body);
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
