// Builds a portable Windows version of Billing Software:
//
//   dist/Billing Software/            <- copy this folder to any Windows PC
//     Start Billing Software.bat      <- double-click to run
//     READ ME FIRST.txt
//     app/                            <- the program (server + web pages)
//     runtime/node.exe                <- Node.js for Windows 10 and 11 (64-bit)
//     runtime/legacy-x64/node.exe     <- Node.js 12 for Windows 7 and 8 (64-bit)
//     runtime/legacy-x86/node.exe     <- Node.js 12 for 32-bit Windows
//     data/                           <- billing.db and daily backups live here
//   dist/Billing-Software-Windows.zip <- the same folder, zipped
//
// The start file picks the right Node.js for the PC. Current Node.js needs
// Windows 10 or newer; Node 12 is the newest that runs on Windows 7 and 8.
//
// Run from the backend folder with: npm run package:windows
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import AdmZip from 'adm-zip';
import { build } from 'esbuild';

// The copies of Node.js bundled with the app, and where each goes.
const RUNTIMES = [
  { version: 'v26.15.0', platform: 'win-x64', folder: '', label: 'Windows 10 and 11' },
  { version: 'v12.22.12', platform: 'win-x64', folder: 'legacy-x64', label: 'Windows 7 and 8 (64-bit)' },
  { version: 'v12.22.12', platform: 'win-x86', folder: 'legacy-x86', label: '32-bit Windows' }
];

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

// Downloads a Windows Node.js zip once (cached) and checks its checksum.
async function getNodeZip({ version, platform }) {
  const dist = `node-${version}-${platform}`;
  const baseUrl = `https://nodejs.org/dist/${version}`;
  fs.mkdirSync(cacheDir, { recursive: true });
  const file = path.join(cacheDir, `${dist}.zip`);
  const sums = (await download(`${baseUrl}/SHASUMS256.txt`)).toString();
  const expected = sums.split('\n').find((line) => line.endsWith(`  ${dist}.zip`))?.split(/\s+/)[0];
  if (!expected) throw new Error(`No checksum found for ${dist}.zip`);

  const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
  if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === expected) return { file, dist };

  console.log(`  Downloading ${dist}.zip ...`);
  const zip = await download(`${baseUrl}/${dist}.zip`);
  if (sha256(zip) !== expected) throw new Error(`Downloaded ${dist}.zip failed its checksum check`);
  fs.writeFileSync(file, zip);
  return { file, dist };
}

const START_BAT = `@echo off
setlocal
title Billing Software
cd /d "%~dp0"
set "DATA_DIR=%~dp0data"
set "OPEN_BROWSER=1"
set "NODE_ENV=production"

rem Pick the Node.js that runs on this PC. Windows 10 and 11 (64-bit) use
rem runtime\\node.exe. Windows 7 and 8, and 32-bit Windows, use Node.js 12.
rem Only Windows 10 and 11 have CurrentMajorVersionNumber in the registry.
set "NODE=%~dp0runtime\\node.exe"
set "NODE_FLAGS=--disable-warning=ExperimentalWarning"
set "ARCH=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 set "ARCH=x86"
set "LEGACY="
if "%ARCH%"=="x86" set "LEGACY=1"
reg query "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion" /v CurrentMajorVersionNumber >nul 2>&1 || set "LEGACY=1"
if defined LEGACY set "NODE=%~dp0runtime\\legacy-%ARCH%\\node.exe"
if defined LEGACY set "NODE_FLAGS="

echo Starting Billing Software...
"%NODE%" %NODE_FLAGS% "%~dp0app\\server.js"
rem A crash on startup gives a negative exit code. If the Windows 10/11
rem Node.js crashed, try the one for older Windows instead.
if not errorlevel 0 if not defined LEGACY goto use_legacy
goto finished

:use_legacy
echo.
echo Starting again with the Node.js for older Windows...
"%~dp0runtime\\legacy-%ARCH%\\node.exe" "%~dp0app\\server.js"

:finished
if not errorlevel 0 goto failed
if errorlevel 1 goto failed
goto :eof

:failed
echo.
echo Billing Software stopped because of the error above.
pause
`;

const README = `BILLING SOFTWARE - PORTABLE VERSION
===================================

START
  Double-click "Start Billing Software.bat".
  The app opens in your web browser. Keep the black window open while you
  use the app; close it to stop the app.

  Nothing needs to be installed. The app works without internet.
  It runs on Windows 7, 8, 10 and 11, 64-bit and 32-bit.

BROWSER
  The app opens in Google Chrome, Firefox or Microsoft Edge if one is
  installed. Internet Explorer is too old to run it. If the page stays
  blank, install Google Chrome or Firefox and open the address shown in the
  black window (usually http://localhost:5000).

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
    target: 'node12', // the portable app also runs on Node 12 (Windows 7 and 8)
    format: 'cjs',
    minify: true,
    legalComments: 'external',
    logLevel: 'warning'
  });
  fs.cpSync(path.join(frontendDir, 'dist'), path.join(outDir, 'app', 'public'), { recursive: true });

  for (const runtime of RUNTIMES) {
    step(`Adding Node.js ${runtime.version} (${runtime.platform}) for ${runtime.label}`);
    const { file, dist } = await getNodeZip(runtime);
    const nodeZip = new AdmZip(file);
    const target = path.join(outDir, 'runtime', runtime.folder);
    fs.mkdirSync(target, { recursive: true });
    for (const name of ['node.exe', 'LICENSE']) {
      const entry = nodeZip.getEntry(`${dist}/${name}`);
      if (!entry) throw new Error(`${name} not found in ${dist}.zip`);
      fs.writeFileSync(path.join(target, name), entry.getData());
    }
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
