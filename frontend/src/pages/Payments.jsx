import { useState, useEffect, useCallback } from 'react';
import { Plus } from 'lucide-react';
import { api, showError, todayISO, formatDay } from '../lib/api';

export default function Payments() {
  const [payments, setPayments] = useState([]);
  const [clients, setClients] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    clientId: '',
    invoiceId: '',
    amount: '',
    mode: 'Cash',
    date: todayISO()
  });

  const fetchData = useCallback(() => {
    return Promise.all([
      api.get('/payments'),
      api.get('/clients'),
      api.get('/invoices')
    ]).then(([pRes, cRes, iRes]) => {
      setPayments(pRes.data);
      setClients(cRes.data);
      setInvoices(iRes.data);
    }).catch(err => showError(err, 'Could not load payments.'));
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSubmit = (e) => {
    e.preventDefault();
    api.post('/payments', formData).then(() => {
      setShowModal(false);
      setFormData(prev => ({ ...prev, amount: '', invoiceId: '' }));
      fetchData();
    }).catch(err => showError(err, 'Could not save the payment.'));
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Payments</h1>
        <button onClick={() => setShowModal(true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm">
          <Plus className="w-4 h-4" /> Record Payment
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50 text-gray-500 font-medium">
              <tr>
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">Client</th>
                <th className="px-6 py-3">Invoice Ref</th>
                <th className="px-6 py-3">Mode</th>
                <th className="px-6 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {payments.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50/50">
                  <td className="px-6 py-4">{formatDay(p.date)}</td>
                  <td className="px-6 py-4 font-medium text-gray-900">{p.client?.name}</td>
                  <td className="px-6 py-4 text-gray-500">{p.invoice ? p.invoice.invoiceNumber : 'Advance / General'}</td>
                  <td className="px-6 py-4">
                    <span className="px-2 py-1 bg-gray-100 rounded text-xs">{p.mode}</span>
                  </td>
                  <td className="px-6 py-4 text-right font-bold text-green-600">₹{p.amount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-4">Record Payment</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                <input type="date" required className="w-full px-3 py-2 border rounded-lg" value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Client *</label>
                <select required className="w-full px-3 py-2 border rounded-lg" value={formData.clientId} onChange={e => setFormData({...formData, clientId: e.target.value, invoiceId: ''})}>
                  <option value="">Select...</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Link to Invoice (Optional)</label>
                <select className="w-full px-3 py-2 border rounded-lg" value={formData.invoiceId} onChange={e => {
                  const invId = e.target.value;
                  const inv = invoices.find(i => i.id.toString() === invId);
                  setFormData({...formData, invoiceId: invId, amount: inv ? String(inv.grandTotal) : formData.amount})
                }}>
                  <option value="">None (Advance / Account Payment)</option>
                  {invoices.filter(i => i.clientId === parseInt(formData.clientId)).map(i => (
                    <option key={i.id} value={i.id}>{i.invoiceNumber} (₹{i.grandTotal})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Amount (₹) *</label>
                  <input type="number" step="0.01" min="0.01" required className="w-full px-3 py-2 border rounded-lg" value={formData.amount} onChange={e => setFormData({...formData, amount: e.target.value})} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mode</label>
                  <select className="w-full px-3 py-2 border rounded-lg" value={formData.mode} onChange={e => setFormData({...formData, mode: e.target.value})}>
                    <option>Cash</option>
                    <option>Cheque</option>
                    <option>Online/UPI</option>
                    <option>Bank Transfer</option>
                  </select>
                </div>
              </div>

              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg">Save Payment</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
