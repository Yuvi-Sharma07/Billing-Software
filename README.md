# Courier Billing Software

[![CI](https://github.com/Yuvi-Sharma07/Billing-Software/actions/workflows/ci.yml/badge.svg)](https://github.com/Yuvi-Sharma07/Billing-Software/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/live%20demo-open-161616)](https://yuvi-sharma07.github.io/Billing-Software/)
[![License: ISC](https://img.shields.io/badge/license-ISC-6B6B6B)](LICENSE)

**[Open the live demo](https://yuvi-sharma07.github.io/Billing-Software/)**: it runs entirely in your browser with sample data. Nothing to install, and nothing you type leaves your browser.

Billing for courier and logistics businesses. Record pick-ups, price them from each client's rate card, bill them on invoices and keep track of who has paid.

It runs on your own PC and keeps all your data there. No internet, account or database server needed.

![A pick-up is priced from the rate card, billed on an invoice and marked paid](docs/demo.gif)

## What it does

- **Clients**: names, addresses and phone numbers, each with its own code (`CLI-0001`).
- **Rates**: a price per kg for weight ranges, or one flat price, for each client and destination state.
- **Pick-ups**: C-Note number, destination, pieces and weight. The amount is priced from the client's rate card, and the form shows how it was worked out. All Indian states and cities are built in.
- **Invoices**: bill a client's unbilled pick-ups, adjust any amount, set the tax rate, then print or save the invoice as a PDF.
- **Payments**: record a payment against an invoice or on account. Each invoice shows Paid, Part paid or Unpaid.
- **Overview**: total billed, what is still owed and by whom, and today's pick-ups.
- **Backups**: a copy of your data is saved automatically each day.

## Screenshots

<p>
  <img src="docs/screenshots/overview.png" alt="Overview: billed, outstanding, today's pick-ups, recent pick-ups and who owes" width="49%">
  <img src="docs/screenshots/pickups.png" alt="Pick-ups: entry form priced from the rate card, and the list of pick-ups" width="49%">
</p>
<p>
  <img src="docs/screenshots/invoices.png" alt="Invoices with their payment status" width="49%">
  <img src="docs/screenshots/invoice.png" alt="A printable invoice" width="49%">
</p>
<p>
  <img src="docs/screenshots/phone.png" alt="The overview on a phone" width="24%">
</p>

## Try it

**In your browser:** open the [live demo](https://yuvi-sharma07.github.io/Billing-Software/). It has sample clients, pick-ups, invoices and payments, and your changes are kept in your browser until you click **Reset demo**.

**On your PC:** you need [Node.js](https://nodejs.org/) 22.13 or newer.

```bash
git clone https://github.com/Yuvi-Sharma07/Billing-Software.git
cd Billing-Software
cd frontend && npm install && cd ..
cd backend && npm install
npm run demo
```

The app opens at `http://localhost:5050` with the same sample data. The businesses and amounts are made up. The demo keeps its data in `backend/demo-data/`, apart from your real data. To start it again from scratch, run `npm run demo -- --reset`.

## Use it on a Windows PC (double-click, nothing to install)

Build the portable version once, on any PC with Node.js:

```bash
cd backend
npm run package:windows
```

This creates the folder `dist/Billing Software` and a zip of it, `dist/Billing-Software-Windows.zip`. The folder holds the app and its own copies of Node.js, so it runs on **Windows 7, 8, 10 and 11**, 64-bit and 32-bit. The start file picks the right one: current Node.js on Windows 10 and 11, and Node.js 12 (the newest that runs there) on Windows 7, 8 and 32-bit Windows.

- **Start**: copy the folder to the Windows PC and double-click **Start Billing Software.bat**. The app opens in the browser. Keep the black window open while you use it, and close it to stop the app.
- **Your data** is the file `data\billing.db` inside the folder. A backup is saved each day in `data\backups\`, and the last 30 are kept.
- **Move to another PC**: close the app and copy the whole folder. The data goes with it.
- **Update**: copy the new version's files over the old folder. The `data` folder is never replaced.
- **Bring data from the older version**: before the first start, put your old `dev.db` file in the `data` folder. The app picks it up automatically.

The app opens in Google Chrome, Firefox or Edge if one is installed (Chrome 109 and Firefox 115, the newest for Windows 7, are enough). Internet Explorer is too old: it shows a message asking for another browser.

If Windows says "Windows protected your PC", click **More info**, then **Run anyway**. To avoid this, right-click the zip before unzipping, choose **Properties**, tick **Unblock** and click **OK**.

## Development

Run the backend and the frontend in two terminals:

```bash
cd backend
npm run dev
```

```bash
cd frontend
npm run dev
```

Open the address Vite prints, usually `http://localhost:5173`. It forwards API calls to the backend on port 5000. On first start the backend creates `backend/data/billing.db`.

To run everything on one port as users do, run `npm run build` in `frontend`, then `npm start` in `backend`, and open `http://localhost:5000`.

Optional settings go in `backend/.env`:

| Setting | Default | What it does |
| --- | --- | --- |
| `PORT` | `5000` | Port to use. If it is taken, the next free one is used. |
| `DATA_DIR` | `backend/data` | Folder for `billing.db` and its backups. |
| `DB_PATH` | | Use this exact database file instead. |

Other commands:

- `npm test` in `backend` runs the tests (billing rules, and the server's security checks). They run in under a second.
- `npm run lint` in `frontend` checks the code.
- `npm run build:demo` in `frontend` builds the browser-only live demo into `frontend/dist-demo`.
- `npm run generate:locations` in `frontend` rebuilds the list of Indian states and cities.

Every push and pull request runs the tests, lint and both builds on GitHub ([CI](.github/workflows/ci.yml)). Every push to `main` publishes the live demo to GitHub Pages ([deploy](.github/workflows/deploy-demo.yml)).

## Your data stays on your PC

- Everything is saved in one SQLite file. Nothing is sent to the internet.
- The app only accepts connections from the same PC, so other devices on your network cannot open it.
- Only the app itself can use its API, so other websites open in your browser cannot read or change your data.
- Data files are listed in `.gitignore`, so they are never pushed to GitHub.
- Settings shows exactly where the data file and backups are.

## How it's built

- **One API, two places to run it.** The billing rules live in `backend/core`. They run on the server (Node's built-in SQLite) and also, unchanged, inside the browser for the live demo (SQLite compiled to WebAssembly with sql.js). The demo behaves exactly like the real app.
- **No database server, no native add-ons, down to Windows 7.** The server uses only Node's own `http` module. It stores data with Node's built-in `node:sqlite` where available, and on Node 12 (the newest Node.js for Windows 7) with sql.js instead, writing the same `billing.db` file. So the whole app runs from a plain folder, packaged as a double-click Windows app with its own Node.js.
- **Money stays consistent.** Invoices are created and changed inside database transactions. Codes and invoice numbers never repeat, payments survive deleting an invoice, and totals are recalculated when a billed pick-up changes.
- **Local and private by design.** The server listens only on the PC itself, allows only its own pages to call the API (CORS), refuses look-alike host names, and keeps a daily backup.
- **Small and fast.** The app downloads about 400 KB of JavaScript and CSS, 126 KB compressed (it was 8.9 MB before the Indian state and city data was cut down to what the app uses). Pages load on demand, and the fonts are bundled so it looks the same offline.
- **Tested.** 18 automated tests cover the billing rules and the server's security checks, and run on every push.

## Project structure

```text
backend/
  core/routes.mjs              the billing API and its rules (shared with the live demo)
  core/schema.mjs              tables and database helpers (shared)
  core/router.mjs              runs the API without a web server (demo and tests)
  core/demo-data.mjs           sample data for both demos
  server.js                    the server (Node's http module): security, backups, web pages
  db.js                        SQLite on the PC: node:sqlite, or sql.js on older Node
  test/                        npm test
  scripts/demo.mjs             npm run demo
  scripts/package-windows.mjs  npm run package:windows
frontend/
  src/pages/                   one file per screen
  src/components/              layout and shared UI pieces
  src/lib/                     API calls, formatting, shared styles
  src/demo/                    the live demo's in-browser API (sql.js)
  src/data/                    Indian states and cities
.github/workflows/             CI and the live demo deployment
docs/                          screenshots and the demo GIF for this README
```

## Built with

React 19, Vite and Tailwind CSS 4 for the web pages. Node.js with its built-in `http` module and SQLite for the backend (sql.js on older Node), and sql.js (SQLite in WebAssembly) for the live demo. Tests use Node's built-in test runner. Inter and IBM Plex Mono fonts, bundled with the app.

## Author

**Yuvraj Sharma**: [github.com/Yuvi-Sharma07](https://github.com/Yuvi-Sharma07)

## License

[ISC](LICENSE). The list of Indian states and cities in `frontend/src/data/india-locations.json` is generated from [country-state-city](https://github.com/harpreetkhalsagtbit/country-state-city), which is licensed under GPL-3.0. The Inter and IBM Plex Mono fonts are licensed under the SIL Open Font License.
