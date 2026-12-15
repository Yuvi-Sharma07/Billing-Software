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
*   **Database ORM:** Prisma
*   **Database Engine:** SQLite (lightweight, zero-config file database)
*   **Developer Tools:** Nodemon

---

## 📁 Project Structure

```text
Billing-Software/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma     # SQLite Database schema definition
│   │   └── dev.db            # Local database file (git-ignored)
│   ├── server.js             # Express application & API endpoints
│   ├── .env                  # Backend configuration (git-ignored)
│   ├── .gitignore
│   └── package.json
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/       # Layout and Navigation components
│   │   ├── data/             # Generated Indian state/city list
│   │   ├── lib/api.js        # API client and shared helpers
│   │   ├── pages/            # App pages (Dashboard, Clients, Invoices, etc.)
│   │   ├── App.jsx           # Main routing & state coordinator
│   │   ├── index.css         # Global design tokens and utilities
│   │   └── main.jsx
│   ├── .gitignore
│   ├── vite.config.js
│   └── package.json
└── README.md                 # Project documentation
```

---

## 🔒 Data Storage & Privacy

All data stays on your own computer:

*   Everything (clients, rates, pickups, invoices, payments, settings) is stored in one SQLite file, `backend/prisma/dev.db`. Nothing is sent to any online service or cloud.
*   The backend only accepts connections from this computer (`127.0.0.1`), so other devices on your Wi-Fi or network cannot reach it.
*   Only the app itself (pages served from `localhost`) may use the API, so other websites open in your browser cannot read or change your data.
*   **Back up** by copying `backend/prisma/dev.db` somewhere safe (stop the backend first). Restore by copying it back.
*   `dev.db` and `.env` are git-ignored, so your data is never pushed to GitHub.

---

## ⚙️ Getting Started

### Prerequisites
Make sure you have [Node.js](https://nodejs.org/) installed (v18+ recommended).

### 1. Setup Backend

1.  Navigate to the backend directory:
    ```bash
    cd backend
    ```
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Create a `.env` file in the `backend/` folder:
    ```env
    DATABASE_URL="file:./dev.db"
    PORT=5000
    ```
4.  Generate Prisma client and run migrations to create tables:
    ```bash
    npx prisma migrate dev --name init
    ```
    Whenever you pull changes to `prisma/schema.prisma`, run `npx prisma migrate dev` again (give it a short name, e.g. `--name update`) to update your existing database. Your data is kept.
5.  Start the backend development server:
    ```bash
    npm run dev
    ```
    *The server will start running at `http://localhost:5000`.*

### 2. Setup Frontend

1.  Open a new terminal and navigate to the frontend directory:
    ```bash
    cd frontend
    ```
2.  Install dependencies:
    ```bash
    npm install
    ```
3.  Start the Vite development server:
    ```bash
    npm run dev
    ```
    *The application will be accessible at the URL shown in your terminal (typically `http://localhost:5173`).*

    The frontend talks to the backend at `http://localhost:5000/api`. To use a different address, create `frontend/.env` with `VITE_API_URL=http://your-host:port/api`.

    The Indian state and city lists live in `frontend/src/data/india-locations.json`. To regenerate them from the `country-state-city` package, run `npm run generate:locations`.

---

## 📝 License

This project is licensed under the ISC License.
