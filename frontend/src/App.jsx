import { lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import Layout from './components/Layout';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Clients = lazy(() => import('./pages/Clients'));
const Rates = lazy(() => import('./pages/Rates'));
const Pickups = lazy(() => import('./pages/Pickups'));
const Invoices = lazy(() => import('./pages/Invoices'));
const InvoiceDetail = lazy(() => import('./pages/InvoiceDetail'));
const Payments = lazy(() => import('./pages/Payments'));
const Settings = lazy(() => import('./pages/Settings'));

function App() {
  return (
    <Router basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="clients" element={<Clients />} />
          <Route path="rates" element={<Rates />} />
          <Route path="pickups" element={<Pickups />} />
          <Route path="invoices" element={<Invoices />} />
          <Route path="invoices/:id" element={<InvoiceDetail />} />
          <Route path="payments" element={<Payments />} />
          <Route path="settings" element={<Settings />} />
          <Route
            path="*"
            element={
              <div className="flex flex-col items-center gap-3 py-24 text-center">
                <p className="text-muted">This page doesn’t exist.</p>
                <Link to="/" className="text-[13px] underline">Go to Overview</Link>
              </div>
            }
          />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
