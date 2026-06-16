import { useState, useEffect } from 'react';
import axios from 'axios';
import { Plus, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';

const API_URL = 'http://localhost:5000/api';

export default function Invoices() {
  const [invoices, setInvoices] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [clients, setClients] = useState([]);
  const [pickups, setPickups] = useState([]);
  const [overrideAmounts, setOverrideAmounts] = useState({});
  
  const [formData, setFormData] = useState({ clientId: '', pickupIds: [], taxRate: 18 });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    const [invRes, cliRes] = await Promise.all([
      axios.get(`${API_URL}/invoices`),
      axios.get(`${API_URL}/clients`)
    ]);
    setInvoices(invRes.data);
    setClients(cliRes.data);
  };

  useEffect(() => {
    if (formData.clientId) {
      const url = editingId 
        ? `${API_URL}/pickups/unbilled/${formData.clientId}?invoiceId=${editingId}`
        : `${API_URL}/pickups/unbilled/${formData.clientId}`;
        
      axios.get(url).then(res => {
        setPickups(res.data);
        const initialOverrides = {};
        res.data.forEach(p => initialOverrides[p.id] = p.amount);
        setOverrideAmounts(initialOverrides);
      });
    } else {
      setPickups([]);
      setOverrideAmounts({});
    }
  }, [formData.clientId, editingId]);

  const handleAmountChange = (pickupId, newAmount) => {
    setOverrideAmounts(prev => ({
      ...prev,
      [pickupId]: parseFloat(newAmount) || 0
    }));
  };

  const calculateTotals = () => {
    const selectedPickups = pickups.filter(p => formData.pickupIds.includes(p.id.toString()));
    const subtotal = selectedPickups.reduce((sum, p) => sum + (overrideAmounts[p.id] || 0), 0);
    const tax = subtotal * (formData.taxRate / 100);
    const grandTotal = subtotal + tax;
    return { subtotal, tax, grandTotal };
  };

  const handleGenerate = (e) => {
    e.preventDefault();
    if (formData.pickupIds.length === 0) return alert('Select at least one pickup');

    const { subtotal, tax, grandTotal } = calculateTotals();
    const items = formData.pickupIds.map(id => ({
      pickupId: id,
      amount: overrideAmounts[id]
    }));

    const request = editingId 
      ? axios.put(`${API_URL}/invoices/${editingId}`, { clientId: formData.clientId, items, subtotal, tax, grandTotal })
      : axios.post(`${API_URL}/invoices`, { clientId: formData.clientId, items, subtotal, tax, grandTotal });

    request.then(() => {
      setShowModal(false);
      setEditingId(null);
      setFormData({ clientId: '', pickupIds: [], taxRate: 18 });
      fetchData();
    }).catch(err => {
      alert("Failed to save invoice: " + (err.response?.data?.error || err.message));
    });
  };

  const handleEdit = async (inv) => {
    try {
      const res = await axios.get(`${API_URL}/invoices/${inv.id}`);
      const fullInvoice = res.data;
      
      let calculatedTaxRate = 18;
      if (fullInvoice.subtotal > 0) {
        calculatedTaxRate = Math.round((fullInvoice.tax / fullInvoice.subtotal) * 100);
      }
      
      setEditingId(fullInvoice.id);
      setFormData({
        clientId: fullInvoice.clientId,
        pickupIds: fullInvoice.items.map(i => i.pickupId.toString()),
        taxRate: calculatedTaxRate
      });
      setShowModal(true);
    } catch (err) {
      alert("Failed to load invoice details");
    }
  };

  const handleDelete = (id) => {
    if (confirm('Are you sure you want to delete this invoice? The pickups will become unbilled again.')) {
      axios.delete(`${API_URL}/invoices/${id}`).then(() => fetchData());
    }
  };

  const availablePickups = pickups;
  const { subtotal, tax, grandTotal } = calculateTotals();

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Invoices</h1>
        <button onClick={() => {
          setEditingId(null);
          setFormData({ clientId: '', pickupIds: [], taxRate: 18 });
          setShowModal(true);
        }} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm">
          <Plus className="w-4 h-4" /> Generate Invoice
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50 text-gray-500 font-medium">
              <tr>
                <th className="px-6 py-3">Invoice No</th>
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">Client</th>
                <th className="px-6 py-3">Amount</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-gray-50/50">
                  <td className="px-6 py-4 font-bold text-blue-600">{inv.invoiceNumber}</td>
                  <td className="px-6 py-4">{new Date(inv.date).toLocaleDateString()}</td>
                  <td className="px-6 py-4 font-medium text-gray-900">{inv.client.name}</td>
                  <td className="px-6 py-4 font-bold">₹{inv.grandTotal.toFixed(2)}</td>
                  <td className="px-6 py-4 text-right flex justify-end gap-2">
                    <Link to={`/invoices/${inv.id}`} className="text-gray-500 hover:text-blue-600 p-2 rounded-lg inline-flex transition-colors">
                      <Eye className="w-5 h-5" />
                    </Link>
                    <button onClick={() => handleEdit(inv)} className="text-blue-500 hover:text-blue-700 p-2 hover:bg-blue-50 rounded-lg transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
                    </button>
                    <button onClick={() => handleDelete(inv.id)} className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-lg transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden p-6 flex flex-col max-h-[90vh]">
            <h2 className="text-lg font-bold text-gray-900 mb-4">{editingId ? 'Edit Invoice' : 'Generate New Invoice'}</h2>
            <form onSubmit={handleGenerate} className="space-y-4 flex-1 overflow-y-auto pr-2">
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Select Client</label>
                <select required className="w-full px-3 py-2 border rounded-lg" value={formData.clientId} onChange={e => setFormData({...formData, clientId: e.target.value, pickupIds: []})}>
                  <option value="">Select...</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>

              {formData.clientId && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Select Unbilled Pickups</label>
                  <div className="max-h-48 overflow-y-auto border rounded-lg divide-y">
                    {availablePickups.length === 0 ? (
                      <p className="p-4 text-gray-500 text-sm">No available pickups for this client.</p>
                    ) : (
                      availablePickups.map(p => (
                        <label key={p.id} className="flex items-center gap-3 p-3 hover:bg-gray-50">
                          <input 
                            type="checkbox" 
                            className="cursor-pointer"
                            checked={formData.pickupIds.includes(p.id.toString())}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setFormData({...formData, pickupIds: [...formData.pickupIds, p.id.toString()]})
                              } else {
                                setFormData({...formData, pickupIds: formData.pickupIds.filter(id => id !== p.id.toString())})
                              }
                            }}
                          />
                          <span className="flex-1 text-sm">{new Date(p.date).toLocaleDateString()} - {p.destinationCity}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-gray-500">₹</span>
                            <input 
                              type="number" 
                              className="w-24 px-2 py-1 border rounded text-sm font-medium text-gray-900" 
                              value={overrideAmounts[p.id] !== undefined ? overrideAmounts[p.id] : p.amount} 
                              onChange={(e) => handleAmountChange(p.id, e.target.value)}
                            />
                          </div>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Tax Rate (%)</label>
                <input type="number" required className="w-full px-3 py-2 border rounded-lg" value={formData.taxRate} onChange={e => setFormData({...formData, taxRate: parseFloat(e.target.value)})} />
              </div>

              {formData.pickupIds.length > 0 && (
                <div className="bg-gray-50 p-4 rounded-lg space-y-2 border border-gray-100">
                  <div className="flex justify-between text-sm text-gray-600">
                    <span>Subtotal:</span>
                    <span>₹{subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-gray-600">
                    <span>Tax ({formData.taxRate}%):</span>
                    <span>₹{tax.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-gray-900 pt-2 border-t border-gray-200">
                    <span>Grand Total:</span>
                    <span>₹{grandTotal.toFixed(2)}</span>
                  </div>
                </div>
              )}

              <div className="pt-4 flex justify-end gap-3 sticky bottom-0 bg-white pb-2">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-lg">Cancel</button>
                <button type="submit" disabled={!formData.clientId || formData.pickupIds.length === 0} className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg">{editingId ? 'Save Changes' : 'Generate Invoice'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
