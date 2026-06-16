import { useState, useEffect } from 'react';
import axios from 'axios';
import { Plus, Trash2 } from 'lucide-react';
import { Country, State, City } from 'country-state-city';

const API_URL = 'http://localhost:5000/api';

export default function Pickups() {
  const [pickups, setPickups] = useState([]);
  const [clients, setClients] = useState([]);
  const [rates, setRates] = useState([]);
  const [editingId, setEditingId] = useState(null);
  
  const [selectedCountry, setSelectedCountry] = useState('India');
  const [selectedStateCode, setSelectedStateCode] = useState('');
  
  const isIndia = selectedCountry.toLowerCase().trim() === 'india';
  const availableStates = isIndia ? State.getStatesOfCountry('IN') : [];
  const availableCities = isIndia && selectedStateCode ? City.getCitiesOfState('IN', selectedStateCode) : [];
  const [formData, setFormData] = useState({
    date: new Date().toISOString().split('T')[0],
    clientId: '',
    cNoteNumber: '',
    destinationState: '',
    destinationCity: '',
    pcs: 1,
    weight: 0.5,
    amount: 0
  });

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    const [pRes, cRes, rRes] = await Promise.all([
      axios.get(`${API_URL}/pickups`),
      axios.get(`${API_URL}/clients`),
      axios.get(`${API_URL}/rates`)
    ]);
    setPickups(pRes.data);
    setClients(cRes.data);
    setRates(rRes.data);
  };

  const calculateAmount = (clientId, state, weight) => {
    if (!clientId || !state) return 0;
    const clientRates = rates.filter(r => r.clientId === parseInt(clientId));
    const stateRates = clientRates.filter(r => r.state.toLowerCase() === state.toLowerCase());
    
    if (stateRates.length === 0) return 0;

    // Check for flat rate
    const flatRate = stateRates.find(r => r.isFlatRate);
    if (flatRate) return flatRate.flatPrice;

    // Check for weight slab
    const slabRate = stateRates.find(r => weight >= r.minWeight && weight <= r.maxWeight);
    if (slabRate) {
      return weight * slabRate.pricePerKg;
    }
    
    // If no slab matches perfectly, fallback to highest slab per kg
    const defaultRate = stateRates[0];
    return defaultRate.pricePerKg ? weight * defaultRate.pricePerKg : 0;
  };

  const handleFieldChange = (field, value) => {
    const updated = { ...formData, [field]: value };
    updated.amount = calculateAmount(updated.clientId, updated.destinationState, parseFloat(updated.weight) || 0);
    setFormData(updated);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const request = editingId 
      ? axios.put(`${API_URL}/pickups/${editingId}`, formData)
      : axios.post(`${API_URL}/pickups`, formData);

    request.then(() => {
      setEditingId(null);
      setFormData({...formData, cNoteNumber: '', pcs: 1, weight: 0.5, amount: 0});
      fetchData();
    }).catch(error => {
      alert(error.response?.data?.error || "Failed to save pick-up. Please check your inputs.");
      console.error(error);
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setFormData({ date: new Date().toISOString().split('T')[0], clientId: '', cNoteNumber: '', destinationState: '', destinationCity: '', pcs: 1, weight: 0.5, amount: 0 });
    setSelectedCountry('India');
    setSelectedStateCode('');
  };

  const handleEdit = (p) => {
    setFormData({
      date: p.date.split('T')[0],
      clientId: p.clientId,
      cNoteNumber: p.cNoteNumber,
      destinationState: p.destinationState,
      destinationCity: p.destinationCity,
      pcs: p.pcs,
      weight: p.weight,
      amount: p.amount
    });
    setEditingId(p.id);
    
    // Simplified country/state guess
    if (availableStates.some(s => s.name === p.destinationState)) {
      setSelectedCountry('India');
      setSelectedStateCode(availableStates.find(s => s.name === p.destinationState).isoCode);
    } else {
      setSelectedCountry('Other');
      setSelectedStateCode('');
    }
  };

  return (
    <div className="space-y-6 h-[calc(100vh-6rem)] flex flex-col">
      <div className="flex justify-between items-center shrink-0">
        <h1 className="text-2xl font-bold text-gray-900">Pick-Up Management</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 min-h-0">
        
        {/* Left Side: Permanent Form */}
        <div className="lg:col-span-1 bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col h-full overflow-y-auto">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-gray-900">{editingId ? 'Edit Pick-Up' : 'New Pick-Up Entry'}</h2>
            {editingId && (
              <button onClick={cancelEdit} className="text-sm text-red-600 hover:bg-red-50 px-3 py-1 rounded-lg transition-colors font-medium">Cancel Edit</button>
            )}
          </div>
          
          <form onSubmit={handleSubmit} className="space-y-4 flex-1">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                <input type="date" required className="w-full px-3 py-2 border rounded-lg" value={formData.date} onChange={e => setFormData({...formData, date: e.target.value})} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">C-Note No.</label>
                <input type="text" required className="w-full px-3 py-2 border rounded-lg uppercase" value={formData.cNoteNumber} onChange={e => setFormData({...formData, cNoteNumber: e.target.value.toUpperCase()})} />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Client *</label>
              <select required className="w-full px-3 py-2 border rounded-lg" value={formData.clientId} onChange={e => handleFieldChange('clientId', e.target.value)}>
                <option value="">Select Client...</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name} ({c.clientCode})</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Country *</label>
              <input required type="text" className="w-full px-3 py-2 border rounded-lg" value={selectedCountry} onChange={e => {
                setSelectedCountry(e.target.value);
                setSelectedStateCode('');
                setFormData(prev => ({ ...prev, destinationState: '', destinationCity: '' }));
              }} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">State *</label>
                {isIndia ? (
                  <select required className="w-full px-3 py-2 border rounded-lg" value={selectedStateCode} onChange={e => {
                    const code = e.target.value;
                    setSelectedStateCode(code);
                    const stateObj = availableStates.find(s => s.isoCode === code);
                    handleFieldChange('destinationState', stateObj ? stateObj.name : '');
                    setFormData(prev => ({ ...prev, destinationCity: '' }));
                  }}>
                    <option value="">Select State...</option>
                    {availableStates.map(s => <option key={s.isoCode} value={s.isoCode}>{s.name}</option>)}
                  </select>
                ) : (
                  <input required type="text" className="w-full px-3 py-2 border rounded-lg" value={formData.destinationState} onChange={e => handleFieldChange('destinationState', e.target.value)} />
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">City *</label>
                {isIndia ? (
                  <select required className="w-full px-3 py-2 border rounded-lg" value={formData.destinationCity} onChange={e => setFormData({...formData, destinationCity: e.target.value})}>
                    <option value="">Select City...</option>
                    {availableCities.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
                  </select>
                ) : (
                  <input required type="text" className="w-full px-3 py-2 border rounded-lg" value={formData.destinationCity} onChange={e => setFormData({...formData, destinationCity: e.target.value})} />
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">PCS</label>
                <input type="number" required min="1" className="w-full px-3 py-2 border rounded-lg" value={formData.pcs} onChange={e => setFormData({...formData, pcs: e.target.value})} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Weight</label>
                <input type="number" step="0.01" required min="0.1" className="w-full px-3 py-2 border rounded-lg" value={formData.weight} onChange={e => handleFieldChange('weight', e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Amount</label>
                <input type="number" step="0.01" required className="w-full px-3 py-2 border rounded-lg bg-gray-50 font-bold" value={formData.amount} onChange={e => setFormData({...formData, amount: parseFloat(e.target.value)})} />
              </div>
            </div>

            <div className="pt-6">
              <button type="submit" className="w-full px-4 py-3 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm">
                {editingId ? 'Update Pick-Up' : 'Save & Add New Pick-Up'}
              </button>
            </div>
          </form>
        </div>

        {/* Right Side: Table */}
        <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-gray-100 flex flex-col h-full overflow-hidden">
          <div className="flex-1 overflow-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50 text-gray-500 font-medium">
              <tr>
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">C-Note</th>
                <th className="px-6 py-3">Client</th>
                <th className="px-6 py-3">Destination</th>
                <th className="px-6 py-3">Weight</th>
                <th className="px-6 py-3">Amount</th>
                <th className="px-6 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {pickups.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50/50">
                  <td className="px-6 py-4">{new Date(p.date).toLocaleDateString()}</td>
                  <td className="px-6 py-4 font-medium text-gray-900">{p.cNoteNumber}</td>
                  <td className="px-6 py-4">{p.client.name}</td>
                  <td className="px-6 py-4">{p.destinationCity}, {p.destinationState}</td>
                  <td className="px-6 py-4">{p.weight} kg ({p.pcs} pcs)</td>
                  <td className="px-6 py-4 font-bold text-gray-900">₹{p.amount}</td>
                  <td className="px-6 py-4 text-right flex justify-end gap-2">
                    <button onClick={() => handleEdit(p)} className="text-blue-500 hover:text-blue-700 p-2 hover:bg-blue-50 rounded-lg transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"></path></svg>
                    </button>
                    <button onClick={() => {
                      if(confirm('Delete?')) axios.delete(`${API_URL}/pickups/${p.id}`).then(() => fetchData())
                    }} className="text-red-500 hover:text-red-700 p-2 hover:bg-red-50 rounded-lg transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
  );
}
