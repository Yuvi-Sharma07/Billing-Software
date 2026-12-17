# Courier Billing Software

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

## Try the demo

You need [Node.js](https://nodejs.org/) 22.13 or newer.

```bash
git clone https://github.com/Yuvi-Sharma07/Billing-Software.git
cd Billing-Software
cd frontend && npm install && cd ..
cd backend && npm install
npm run demo
```

The app opens in your browser at `http://localhost:5050`, filled with sample clients, pick-ups, invoices and payments. The businesses and amounts are made up. The demo keeps its data in `backend/demo-data/`, apart from your real data. To start it again from scratch, run `npm run demo -- --reset`.

## Use it on a Windows PC (double-click, nothing to install)

Build the portable version once, on any PC with Node.js:

```bash
cd backend
npm run package:windows
```

This creates the folder `dist/Billing Software` and a zip of it, `dist/Billing-Software-Windows.zip`. The folder holds the app and its own copy of Node.js.

- **Start**: copy the folder to the Windows PC and double-click **Start Billing Software.bat**. The app opens in the browser. Keep the black window open while you use it, and close it to stop the app.
- **Your data** is the file `data\billing.db` inside the folder. A backup is saved each day in `data\backups\`, and the last 30 are kept.
- **Move to another PC**: close the app and copy the whole folder. The data goes with it.
- **Update**: copy the new version's files over the old folder. The `data` folder is never replaced.
- **Bring data from the older version**: before the first start, put your old `dev.db` file in the `data` folder. The app picks it up automatically.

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

- `npm run lint` in `frontend` checks the code.
- `npm run generate:locations` in `frontend` rebuilds the list of Indian states and cities.

## Your data stays on your PC

- Everything is saved in one SQLite file. Nothing is sent to the internet.
- The app only accepts connections from the same PC, so other devices on your network cannot open it.
- Only the app itself can use its API, so other websites open in your browser cannot read or change your data.
- Data files are listed in `.gitignore`, so they are never pushed to GitHub.
- Settings shows exactly where the data file and backups are.

## Project structure

```text
backend/
  server.js                    API, and serves the built web pages
  db.js                        SQLite tables (Node's built-in node:sqlite)
  scripts/demo.mjs             npm run demo
  scripts/package-windows.mjs  npm run package:windows
frontend/
  src/pages/                   one file per screen
  src/components/              layout and shared UI pieces
  src/lib/                     API calls, formatting, shared styles
  src/data/                    Indian states and cities
docs/                          screenshots and the demo GIF for this README
```

## Built with

React 19, Vite and Tailwind CSS 4 for the web pages. Node.js and Express 5 with Node's built-in SQLite for the backend. Inter and IBM Plex Mono fonts, bundled with the app.

## License

ISC. The list of Indian states and cities in `frontend/src/data/india-locations.json` is generated from [country-state-city](https://github.com/harpreetkhalsagtbit/country-state-city), which is licensed under GPL-3.0. The Inter and IBM Plex Mono fonts are licensed under the SIL Open Font License.
