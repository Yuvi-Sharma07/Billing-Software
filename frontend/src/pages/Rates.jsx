import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, showError, INDIA_STATES, isIndia } from '../lib/api';

const EMPTY_FORM = { clientId: '', state: '', minWeight: '0', maxWeight: '0', pricePerKg: '0', isFlatRate: false, flatPrice: '0' };

export default function Rates() {
  const [rates, setRates] = useState([]);
  const [clients, setClients] = useState([]);
  const [selectedFilterClient, setSelectedFilterClient] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [selectedCountry, setSelectedCountry] = useState('India');
  const [selectedStateCode, setSelectedStateCode] = useState('');
  const countryIsIndia = isIndia(selectedCountry);

  const [formData, setFormData] = useState(EMPTY_FORM);

  const fetchRates = useCallback(() => {
    return api.get('/rates')
      .then(res => setRates(res.data))
      .catch(err => showError(err, 'Could not load rates.'));
  }, []);

  useEffect(() => {
    fetchRates();
    api.get('/clients')
      .then(res => setClients(res.data))
      .catch(err => showError(err, 'Could not load clients.'));
  }, [fetchRates]);

  const resetForm = () => {
    setEditingId(null);
    setFormData(EMPTY_FORM);
    setSelectedCountry('India');
    setSelectedStateCode('');
  };

  const closeModal = () => {
    setShowModal(false);
    resetForm();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.clientId) return alert('Please select a client');

    const request = editingId
      ? api.put(`/rates/${editingId}`, formData)
      : api.post('/rates', formData);

    request.then(() => {
      closeModal();
      fetchRates();
    }).catch(err => showError(err, 'Could not save the rate slab.'));
  };

  const handleEdit = (rate) => {
    setFormData({
      clientId: String(rate.clientId),
      state: rate.state,
      minWeight: String(rate.minWeight),
      maxWeight: String(rate.maxWeight),
      pricePerKg: String(rate.pricePerKg),
      isFlatRate: rate.isFlatRate,
      flatPrice: String(rate.flatPrice ?? 0)
    });
    setEditingId(rate.id);

    const indianState = INDIA_STATES.find(s => s.name === rate.state);
    if (indianState) {
      setSelectedCountry('India');
      setSelectedStateCode(indianState.isoCode);
    } else {
      setSelectedCountry('Other'); // Manual input mode
      setSelectedStateCode('');
    }

    setShowModal(true);
  };

  const deleteRate = (id) => {
    if (confirm('Delete this rate slab?')) {
      api.delete(`/rates/${id}`)
        .then(() => fetchRates())
        .catch(err => showError(err, 'Could not delete the rate slab.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Rate Management</h1>
        <div className="flex items-center gap-4">
          <select
            className="px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white min-w-[200px]"
            value={selectedFilterClient}
            onChange={(e) => setSelectedFilterClient(e.target.value)}
          >
            <option value="">All Clients</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button onClick={() => {
            resetForm();
            setShowModal(true);
          }} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm">
            <Plus className="w-4 h-4" /> Add Rate Slab
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50 text-gray-500 font-medium">
              <tr>
                <th className="px-6 py-3">Client</th>
                <th className="px-6 py-3">State/Region</th>
                <th className="px-6 py-3">Type</th>
                <th className="px-6 py-3">Weight Range (kg)</th>
                <th className="px-6 py-3">Price/Rate</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rates
                .filter(rate => !selectedFilterClient || rate.clientId === parseInt(selectedFilterClient))
                .map((rate) => (
                <tr key={rate.id} className="hover:bg-gray-50/50">
                  <td className="px-6 py-4 font-medium text-gray-900">{rate.client?.name || 'Unknown'}</td>
                  <td className="px-6 py-4 font-medium text-gray-900">{rate.state}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${rate.isFlatRate ? 'bg-purple-50 text-purple-600' : 'bg-blue-50 text-blue-600'}`}>
                      {rate.isFlatRate ? 'Flat Rate' : 'Per KG'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {rate.isFlatRate ? '-' : `${rate.minWeight} - ${rate.maxWeight} kg`}
                  </td>
                  <td className="px-6 py-4 font-medium text-gray-900">
                    ₹{rate.isFlatRate ? rate.flatPrice : rate.pricePerKg} {rate.isFlatRate ? '' : '/ kg'}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex justify-end gap-2">
                      <button onClick={() => handleEdit(rate)} title="Edit" className="text-blue-500 hover:text-blue-700 p-2 hover:bg-blue-50 rounded-lg transition-colors">
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
                      </button>
                      <button onClick={() => deleteRate(rate.id)} title="Delete" className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-lg transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden p-6">
            <h2 className="text-lg font-bold text-gray-900 mb-4">{editingId ? 'Edit Rate Slab' : 'Add Rate Slab'}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Select Client *</label>
                <select required className="w-full px-3 py-2 border rounded-lg" value={formData.clientId} onChange={e => setFormData({...formData, clientId: e.target.value})}>
                  <option value="">Select...</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Country</label>
                  <input required type="text" className="w-full px-3 py-2 border rounded-lg" value={selectedCountry} onChange={e => {
                    setSelectedCountry(e.target.value);
                    setSelectedStateCode('');
                    setFormData(prev => ({ ...prev, state: '' }));
                  }} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">State / Region *</label>
                  {countryIsIndia ? (
                    <select required className="w-full px-3 py-2 border rounded-lg" value={selectedStateCode} onChange={e => {
                      const code = e.target.value;
                      setSelectedStateCode(code);
                      const stateObj = INDIA_STATES.find(s => s.isoCode === code);
                      setFormData(prev => ({ ...prev, state: stateObj ? stateObj.name : '' }));
                    }}>
                      <option value="">Select State...</option>
                      {INDIA_STATES.map(s => <option key={s.isoCode} value={s.isoCode}>{s.name}</option>)}
                    </select>
                  ) : (
                    <input required type="text" className="w-full px-3 py-2 border rounded-lg" value={formData.state} onChange={e => setFormData({...formData, state: e.target.value})} />
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 mb-2">
                <input type="checkbox" id="flatRate" checked={formData.isFlatRate} onChange={e => setFormData({...formData, isFlatRate: e.target.checked})} />
                <label htmlFor="flatRate" className="text-sm text-gray-700">Is Flat Rate?</label>
              </div>

              {!formData.isFlatRate ? (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Min Wt (kg)</label>
                      <input type="number" step="0.01" min="0" required className="w-full px-3 py-2 border rounded-lg" value={formData.minWeight} onChange={e => setFormData({...formData, minWeight: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">Max Wt (kg)</label>
                      <input type="number" step="0.01" min={formData.minWeight || 0} required className="w-full px-3 py-2 border rounded-lg" value={formData.maxWeight} onChange={e => setFormData({...formData, maxWeight: e.target.value})} />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Price per KG (₹)</label>
                    <input type="number" step="0.01" min="0" required className="w-full px-3 py-2 border rounded-lg" value={formData.pricePerKg} onChange={e => setFormData({...formData, pricePerKg: e.target.value})} />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Flat Price (₹)</label>
                  <input type="number" step="0.01" min="0" required className="w-full px-3 py-2 border rounded-lg" value={formData.flatPrice} onChange={e => setFormData({...formData, flatPrice: e.target.value})} />
                </div>
              )}

              <div className="pt-4 flex justify-end gap-3">
                <button type="button" onClick={closeModal} className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-lg">Cancel</button>
                <button type="submit" className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg">Save Rate</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
