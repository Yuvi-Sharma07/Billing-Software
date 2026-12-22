// The app's server: answers the billing API and serves the web pages.
//
// Uses only Node's own http module, so the portable Windows app can run it on
// Node 12 (the newest Node.js for Windows 7 and 8) as well as on current Node.
// The billing API itself is in core/ and is shared with the live demo.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { openDatabase } = require('./db');
const { createApi } = require('./core/router.mjs');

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
const MAX_BODY_BYTES = 1024 * 1024;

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

// Keeps one backup per day of use (the most recent 30).
function dailyBackup(db) {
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
// Security
// ---------------------------------------------------------------------------

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);
const hostnameOf = (hostHeader) => String(hostHeader || '').replace(/:\d+$/, '').toLowerCase();

// Only pages served from this computer (the app itself) may call the API, so
// other websites open in the browser cannot read or change the data.
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

function corsHeaders(origin) {
  if (!origin) return {};
  if (!LOCAL_ORIGIN.test(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin'
  };
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

function sendJson(res, status, body, headers = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request too large.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8'
};

// Serves the built web pages. Addresses that are not files (e.g. /invoices/3)
// get index.html, so the app can show the right page.
function serveStatic(req, res, pathname) {
  if (!STATIC_DIR) return sendJson(res, 404, { error: 'Not found.' });
  let relative;
  try {
    relative = decodeURIComponent(pathname);
  } catch {
    return sendJson(res, 400, { error: 'Bad address.' });
  }
  let file = path.join(STATIC_DIR, relative);
  if (file !== STATIC_DIR && !file.startsWith(STATIC_DIR + path.sep)) return sendJson(res, 404, { error: 'Not found.' });

  const stat = fs.existsSync(file) ? fs.statSync(file) : null;
  if (!stat || stat.isDirectory()) {
    if (path.extname(relative)) return sendJson(res, 404, { error: 'Not found.' }); // a missing file
    file = path.join(STATIC_DIR, 'index.html');
  }

  const isAsset = file.startsWith(path.join(STATIC_DIR, 'assets') + path.sep);
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': fs.statSync(file).size,
    // Built assets have a content hash in their name, so they never change
    'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

function createHandler(db) {
  const api = createApi(db);

  return async function handle(req, res) {
    // Reject requests whose Host header is not this computer (blocks DNS-
    // rebinding tricks where a website points its own domain at 127.0.0.1).
    if (HOST === '127.0.0.1' && !LOCAL_HOSTNAMES.has(hostnameOf(req.headers.host))) {
      return sendJson(res, 403, { error: 'Forbidden.' });
    }

    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname !== '/api' && !pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 404, { error: 'Not found.' });
      return serveStatic(req, res, pathname);
    }

    const cors = corsHeaders(req.headers.origin);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      return res.end();
    }

    // Used to detect an already-running copy of the app
    if (pathname === '/api/health') return sendJson(res, 200, { app: 'billing-software', ok: true }, cors);
    // Where the data lives, shown in Settings so the user knows what to back up
    if (pathname === '/api/about') {
      return sendJson(res, 200, { dataFile: DB_FILE, backupFolder: BACKUP_DIR, backupsKept: BACKUPS_TO_KEEP }, cors);
    }

    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const text = await readBody(req);
      if (text.trim()) {
        try {
          body = JSON.parse(text);
        } catch {
          return sendJson(res, 400, { error: 'Request body is not valid JSON.' }, cors);
        }
      }
    }

    const result = api(req.method, req.url, body);
    if (req.method !== 'GET' && result.status < 400) db.save();
    return sendJson(res, result.status, result.data, cors);
  };
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

// On Windows, prefer Chrome, Firefox or Edge over the default browser, which on
// older PCs is often Internet Explorer (too old to run the app).
function windowsBrowser() {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const browsers = [
    ['Google', 'Chrome', 'Application', 'chrome.exe'],
    ['Mozilla Firefox', 'firefox.exe'],
    ['Microsoft', 'Edge', 'Application', 'msedge.exe']
  ];
  for (const parts of browsers) {
    for (const root of roots) {
      const exe = path.join(root, ...parts);
      if (fs.existsSync(exe)) return exe;
    }
  }
  return null;
}

function openBrowser(url) {
  let command;
  const args = [url];
  if (process.platform === 'win32') command = windowsBrowser() || 'explorer.exe';
  else if (process.platform === 'darwin') command = 'open';
  else command = 'xdg-open';
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Opening the browser is a convenience; the address is printed anyway.
  }
}

function isOurAppRunningOn(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: 2000 }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(text).app === 'billing-software');
        } catch {
          resolve(false);
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

function start(db, port, attemptsLeft = 20) {
  const handle = createHandler(db);
  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (err && err.status === 413) return sendJson(res, 413, { error: 'Request too large.' });
      console.error(`[ERROR] ${req.method} ${req.url}:`, err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error.' });
    });
  });

  server.once('listening', () => {
    const url = `http://localhost:${port}`;
    dailyBackup(db);
    console.log('');
    console.log(`  Billing Software is running at ${url}`);
    console.log(`  Data file: ${DB_FILE}`);
    console.log('');
    if (OPEN_BROWSER) {
      console.log('  Keep this window open while you use the app. Close it to stop.');
      console.log('  If the page stays blank, open the address above in Google Chrome or Firefox.');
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
    start(db, port + 1, attemptsLeft - 1);
  });

  server.listen(port, HOST);
}

async function main() {
  adoptOldDatabase();
  const db = await openDatabase(DB_FILE);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      db.close();
      process.exit(0);
    });
  }
  start(db, PORT);
}

main().catch((err) => {
  console.error('Billing Software could not start:', err);
  process.exit(1);
});
