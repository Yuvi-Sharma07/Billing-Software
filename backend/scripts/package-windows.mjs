// Builds a portable Windows version of Billing Software:
//
//   dist/Billing Software/            <- copy this folder to any Windows PC
//     Start Billing Software.bat      <- double-click to run
//     READ ME FIRST.txt
//     app/                            <- the program (server + web pages)
//     runtime/node.exe                <- bundled Node.js, nothing to install
//     data/                           <- billing.db and daily backups live here
//   dist/Billing-Software-Windows.zip <- the same folder, zipped
//
// Run from the backend folder with: npm run package:windows
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { build } from 'esbuild';

const NODE_VERSION = 'v26.15.0'; // Node.js LTS bundled with the app
const NODE_DIST = `node-${NODE_VERSION}-win-x64`;
const NODE_BASE_URL = `https://nodejs.org/dist/${NODE_VERSION}`;

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootDir = path.resolve(backendDir, '..');
const frontendDir = path.join(rootDir, 'frontend');
const distDir = path.join(rootDir, 'dist');
const cacheDir = path.join(distDir, '.cache');
const outDir = path.join(distDir, 'Billing Software');
const zipFile = path.join(distDir, 'Billing-Software-Windows.zip');

const step = (msg) => console.log(`\n> ${msg}`);
const crlf = (text) => text.replace(/\r?\n/g, '\r\n');

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
}

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

// Downloads the Windows Node.js zip once (cached) and checks its checksum.
async function getNodeZip() {
  fs.mkdirSync(cacheDir, { recursive: true });
  const file = path.join(cacheDir, `${NODE_DIST}.zip`);
  const sums = (await download(`${NODE_BASE_URL}/SHASUMS256.txt`)).toString();
  const expected = sums.split('\n').find((line) => line.endsWith(`  ${NODE_DIST}.zip`))?.split(/\s+/)[0];
  if (!expected) throw new Error(`No checksum found for ${NODE_DIST}.zip`);

  const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
  if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === expected) return file;

  console.log(`  Downloading ${NODE_DIST}.zip ...`);
  const zip = await download(`${NODE_BASE_URL}/${NODE_DIST}.zip`);
  if (sha256(zip) !== expected) throw new Error('Downloaded Node.js zip failed its checksum check');
  fs.writeFileSync(file, zip);
  return file;
}

const START_BAT = `@echo off
title Billing Software
cd /d "%~dp0"
set "DATA_DIR=%~dp0data"
set "OPEN_BROWSER=1"
set "NODE_ENV=production"
echo Starting Billing Software...
"%~dp0runtime\\node.exe" --disable-warning=ExperimentalWarning "%~dp0app\\server.js"
if errorlevel 1 (
  echo.
  echo Billing Software stopped because of the error above.
  pause
)
`;

const README = `BILLING SOFTWARE - PORTABLE VERSION
===================================

START
  Double-click "Start Billing Software.bat".
  The app opens in your web browser. Keep the black window open while you
  use the app; close it to stop the app.

  Nothing needs to be installed. The app works without internet.

YOUR DATA
  Everything is saved in one file on this PC:
      data\\billing.db
  Nothing is sent to the internet. Other computers on the network cannot
  open the app.

  A backup copy is made automatically each day you use the app, in
      data\\backups\\
  (the last 30 are kept).

MOVE THE APP TO ANOTHER PC (WITH ALL DATA)
  1. Close the black window to stop the app.
  2. Copy this whole "Billing Software" folder (for example to a pen drive)
     and paste it on the other PC.
  3. Double-click "Start Billing Software.bat" there.

USE DATA FROM THE OLDER VERSION (dev.db)
  1. Stop the app.
  2. Copy your old dev.db file (from backend\\prisma\\dev.db) into the
     data folder.
  3. If data\\billing.db already exists, delete or rename it first.
  4. Start the app. It copies dev.db to billing.db and uses it.

UPDATE TO A NEWER VERSION
  Stop the app, then copy the new version's files over this folder. Your
  data folder is not replaced.

RESTORE A BACKUP
  Stop the app, copy a file from data\\backups\\ to data\\, and rename it to
  billing.db (replacing the current one).

IF WINDOWS WARNS ABOUT THE FILE
  If Windows shows "Windows protected your PC", click "More info" and then
  "Run anyway". To avoid this, before unzipping right-click the zip file,
  choose Properties, tick "Unblock" and click OK.
`;

const DATA_NOTE = `This folder holds your billing data.

  billing.db   all your clients, rates, pickups, invoices, payments, settings
  backups\\     automatic daily backups (the last 30 are kept)

Do not delete this folder. Copy it to keep a backup of everything.
`;

async function main() {
  step('Building the web pages (frontend)');
  run('npm', ['run', 'build'], frontendDir);

  step('Preparing the output folder');
  // Keep any data folder from an earlier build so test data is not lost.
  for (const entry of ['app', 'runtime', 'Start Billing Software.bat', 'READ ME FIRST.txt']) {
    fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
  }
  fs.mkdirSync(path.join(outDir, 'app'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'runtime'), { recursive: true });
  fs.mkdirSync(path.join(outDir, 'data'), { recursive: true });

  step('Bundling the server');
  await build({
    entryPoints: [path.join(backendDir, 'server.js')],
    outfile: path.join(outDir, 'app', 'server.js'),
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    minify: true,
    legalComments: 'external',
    logLevel: 'warning'
  });
  fs.cpSync(path.join(frontendDir, 'dist'), path.join(outDir, 'app', 'public'), { recursive: true });

  step(`Adding Node.js ${NODE_VERSION} for Windows`);
  const nodeZip = new AdmZip(await getNodeZip());
  for (const name of ['node.exe', 'LICENSE']) {
    const entry = nodeZip.getEntry(`${NODE_DIST}/${name}`);
    if (!entry) throw new Error(`${name} not found in the Node.js zip`);
    fs.writeFileSync(path.join(outDir, 'runtime', name), entry.getData());
  }

  step('Writing the start file and instructions');
  fs.writeFileSync(path.join(outDir, 'Start Billing Software.bat'), crlf(START_BAT));
  fs.writeFileSync(path.join(outDir, 'READ ME FIRST.txt'), crlf(README));
  fs.writeFileSync(path.join(outDir, 'data', 'About this folder.txt'), crlf(DATA_NOTE));

  step('Creating the zip file');
  fs.rmSync(zipFile, { force: true });
  const zip = new AdmZip();
  for (const entry of ['Start Billing Software.bat', 'READ ME FIRST.txt', 'app', 'runtime']) {
    const full = path.join(outDir, entry);
    if (fs.statSync(full).isDirectory()) zip.addLocalFolder(full, `Billing Software/${entry}`);
    else zip.addLocalFile(full, 'Billing Software');
  }
  // Only the note goes in data/, so unzipping over an existing copy never
  // replaces anyone's billing.db.
  zip.addLocalFile(path.join(outDir, 'data', 'About this folder.txt'), 'Billing Software/data');
  zip.writeZip(zipFile);

  const mb = (fs.statSync(zipFile).size / 1024 / 1024).toFixed(1);
  console.log(`\nDone.\n  Folder: ${outDir}\n  Zip:    ${zipFile} (${mb} MB)`);
}

main().catch((err) => {
  console.error(`\nPackaging failed: ${err.message}`);
  process.exit(1);
});
