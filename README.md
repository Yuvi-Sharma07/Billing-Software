# Logistics & Courier Billing Software

A comprehensive, full-stack billing and consignment management system designed specifically for logistics and courier companies. This application automates client tracking, shipping rates calculation, consignment (C-Note) logging, invoice generation, and payment tracking with a clean, responsive web interface.

---

## 🚀 Key Features

*   **📊 Interactive Dashboard:** Real-time metrics tracking total revenue, active clients, today's pickup count, and total pending payments alongside a recent activity log.
*   **👥 Client Management:** CRUD operations for client profiles with auto-generating unique client codes (`CLI-XXXX`).
*   **⚖️ Dynamic Rate Slabs:** Configure customized rate cards (flat rate or price-per-kg based on weight brackets) for individual clients per destination state.
*   **package Consignment (Pickup) Logging:** Log individual consignments with unique C-Note tracking numbers, pieces, actual weight, and automated rate calculations.
*   **📄 Automated Invoicing:** Dynamically bundle unbilled pickups into professional invoices, auto-calculating subtotals, custom tax rates, and grand totals with support for adjustments.
*   **💳 Payment Tracking:** Track invoice-specific or general payments (Cash, Cheque, Online) from clients to calculate outstanding balances.
*   **⚙️ Business Settings:** Update global configurations such as Company Name, Billing Address, and default tax rates.

---

## 🛠️ Tech Stack

### Frontend
*   **Core:** React.js, JavaScript (ES6+)
*   **Build Tool:** Vite
*   **Styling:** Modern responsive CSS with custom styling system
*   **Routing:** Client-side page navigation

### Backend
*   **Framework:** Node.js with Express.js
*   **Database:** SQLite, using the engine built into Node.js (`node:sqlite`). No database server or extra install is needed.
*   **Developer Tools:** Nodemon, esbuild (for the portable package)

---

## 📁 Project Structure

```text
Billing-Software/
├── backend/
│   ├── data/                 # billing.db and daily backups (git-ignored)
│   ├── scripts/
│   │   └── package-windows.mjs  # Builds the portable Windows version
│   ├── db.js                 # SQLite database: tables and helpers
│   ├── server.js             # Express app, API endpoints, serves the built frontend
│   ├── .env                  # Optional configuration (git-ignored)
│   └── package.json
├── frontend/
│   ├── public/
│   ├── scripts/              # Generates the Indian state/city list
│   ├── src/
│   │   ├── components/       # Layout and Navigation components
│   │   ├── data/             # Generated Indian state/city list
│   │   ├── lib/api.js        # API client and shared helpers
│   │   ├── pages/            # App pages (Dashboard, Clients, Invoices, etc.)
│   │   ├── App.jsx           # Main routing & state coordinator
│   │   ├── index.css         # Global design tokens and utilities
│   │   └── main.jsx
│   ├── vite.config.js
│   └── package.json
├── dist/                     # Portable Windows build output (git-ignored)
└── README.md
```

---

## 🔒 Data Storage & Privacy

All data stays on your own computer:

*   Everything (clients, rates, pickups, invoices, payments, settings) is stored in one SQLite file, `billing.db`, in the `data` folder. Nothing is sent to any online service or cloud.
*   A backup copy is made automatically each day the app is used, in `data/backups/` (the last 30 are kept).
*   The backend only accepts connections from this computer (`127.0.0.1`), so other devices on your Wi-Fi or network cannot reach it.
*   Only the app itself (pages served from `localhost`) may use the API, so other websites open in your browser cannot read or change your data.
*   The data folder and `.env` are git-ignored, so your data is never pushed to GitHub.

---

## 🖱️ Portable Windows Version (double-click to run)

To run the app on another Windows PC with nothing to install:

1.  On your PC, build the package (needs internet once, to download Node.js for Windows):
    ```bash
    cd backend
    npm install
    npm run package:windows
    ```
    This creates the folder `dist/Billing Software` and the same folder zipped as `dist/Billing-Software-Windows.zip`.
2.  Copy the folder (or the zip, then unzip it) to the other PC, for example with a pen drive.
3.  On that PC, double-click **`Start Billing Software.bat`**. The app opens in the web browser. Keep the black window open while using the app; close it to stop.

**Bring your existing data:** stop the app, then copy your current database into `Billing Software\data\` before the first start:
*   from this repository: `backend/data/billing.db`, or
*   from the older Prisma version: `backend/prisma/dev.db` (it is picked up automatically and copied to `billing.db`).

**Move everything to another PC later:** close the black window and copy the whole `Billing Software` folder. The data is inside it.

**Update to a newer version:** build again and copy the new files over the old folder. The `data` folder is never replaced.

The bundled Node.js version is set in `backend/scripts/package-windows.mjs` (`NODE_VERSION`).

---

## ⚙️ Development Setup

### Prerequisites
[Node.js](https://nodejs.org/) **22.13 or newer** (it includes the built-in SQLite engine).

### 1. Backend

```bash
cd backend
npm install
npm run dev
```

The server starts at `http://localhost:5000` and creates `backend/data/billing.db` on first run. If you have data from the older Prisma version, it copies `backend/prisma/dev.db` there automatically the first time, and the original file is left as it was.

Optional settings go in `backend/.env`: `PORT` (default 5000), `DATA_DIR` (folder for `billing.db` and backups) or `DB_PATH` (exact database file).

### 2. Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the URL shown (usually `http://localhost:5173`). Vite forwards `/api` requests to the backend on port 5000.

To try the production setup on one port, run `npm run build` in `frontend`, then `npm start` in `backend`, and open `http://localhost:5000`.

The Indian state and city lists live in `frontend/src/data/india-locations.json`. To regenerate them from the `country-state-city` package, run `npm run generate:locations` in `frontend`.

---

## 📝 License

This project is licensed under the ISC License.
