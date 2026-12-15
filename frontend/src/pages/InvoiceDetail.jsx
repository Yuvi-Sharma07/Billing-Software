import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { api, errorMessage, formatDay } from '../lib/api';

export default function InvoiceDetail() {
  const { id } = useParams();
  const [invoice, setInvoice] = useState(null);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.get(`/invoices/${id}`), api.get('/settings')])
      .then(([invRes, setRes]) => {
        if (cancelled) return;
        setError(null);
        setInvoice(invRes.data);
        setSettings(setRes.data);
      })
      .catch(err => {
        if (!cancelled) setError(errorMessage(err, 'Could not load this invoice.'));
      });
    return () => { cancelled = true; };
  }, [id]);

  if (error) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-red-600">{error}</p>
        <Link to="/invoices" className="text-blue-600 hover:underline text-sm">Back to invoices</Link>
      </div>
    );
  }
  if (!invoice || !settings || String(invoice.id) !== id) return <div className="p-8">Loading Invoice...</div>;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex justify-between items-center print:hidden">
        <h1 className="text-2xl font-bold text-gray-900">Invoice {invoice.invoiceNumber}</h1>
        <button onClick={handlePrint} className="flex items-center gap-2 bg-gray-900 hover:bg-gray-800 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm">
          <Printer className="w-4 h-4" /> Print PDF
        </button>
      </div>

      {/* Invoice Printable Area */}
      <div className="bg-white p-10 rounded-2xl shadow-sm border border-gray-100 print:shadow-none print:border-none print:p-0">
        
        {/* Header */}
        <div className="flex justify-between items-start border-b-2 border-gray-800 pb-6 mb-6">
          <div>
            <h1 className="text-3xl font-black text-gray-900 tracking-tight uppercase">
              {settings.companyName || 'Trade World Courier'}
            </h1>
            <p className="text-sm text-gray-600 mt-1 max-w-xs">{settings.address || '123 Logistics Park, Delivery Hub City'}</p>
          </div>
          <div className="text-right">
            <h2 className="text-2xl font-bold text-gray-300 uppercase tracking-widest">INVOICE</h2>
            <p className="text-sm font-medium text-gray-900 mt-2">#{invoice.invoiceNumber}</p>
            <p className="text-sm text-gray-500">Date: {new Date(invoice.date).toLocaleDateString()}</p>
          </div>
        </div>

        {/* Bill To */}
        <div className="mb-8">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Bill To:</p>
          <h3 className="text-lg font-bold text-gray-900">{invoice.client.name}</h3>
          {invoice.client.address && <p className="text-sm text-gray-600 mt-1 max-w-sm">{invoice.client.address}</p>}
          {invoice.client.phone && <p className="text-sm text-gray-600 mt-1">Phone: {invoice.client.phone}</p>}
        </div>

        {/* Table */}
        <table className="w-full text-left text-sm mb-8">
          <thead>
            <tr className="border-b-2 border-gray-800 text-gray-900">
              <th className="py-3 font-bold">C-Note No</th>
              <th className="py-3 font-bold">Date</th>
              <th className="py-3 font-bold">Destination</th>
              <th className="py-3 font-bold text-center">Weight</th>
              <th className="py-3 font-bold text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {invoice.items.map((item) => (
              <tr key={item.id}>
                <td className="py-3 font-medium">{item.pickup.cNoteNumber}</td>
                <td className="py-3 text-gray-600">{formatDay(item.pickup.date)}</td>
                <td className="py-3 text-gray-600">{item.pickup.destinationCity}</td>
                <td className="py-3 text-center text-gray-600">{item.pickup.weight} kg</td>
                <td className="py-3 text-right font-medium">₹{item.pickup.amount.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div className="flex justify-end">
          <div className="w-64 space-y-3">
            <div className="flex justify-between text-sm text-gray-600">
              <span>Subtotal</span>
              <span>₹{invoice.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm text-gray-600">
              <span>Tax ({Math.round(invoice.taxRate * 100) / 100}%)</span>
              <span>₹{invoice.tax.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-lg font-bold text-gray-900 pt-3 border-t-2 border-gray-800">
              <span>Total</span>
              <span>₹{invoice.grandTotal.toFixed(2)}</span>
            </div>
          </div>
        </div>

        <div className="mt-16 text-center text-sm text-gray-500 border-t pt-8">
          Thank you for choosing {settings.companyName || 'Trade World Courier'} for your logistics needs.
        </div>

      </div>

      <style>{`
        @media print {
          body * { visibility: hidden; }
          .print\\:hidden { display: none !important; }
          .print\\:shadow-none { box-shadow: none !important; }
          .print\\:border-none { border: none !important; }
          .print\\:p-0 { padding: 0 !important; }
          .max-w-4xl { max-width: 100% !important; }
          .bg-white { background: transparent !important; }
          /* Select the invoice container */
          .bg-white.p-10, .bg-white.p-10 * {
            visibility: visible;
          }
          .bg-white.p-10 {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
        }
      `}</style>
    </div>
  );
}
