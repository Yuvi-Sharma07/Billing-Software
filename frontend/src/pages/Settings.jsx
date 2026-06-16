import { useState, useEffect } from 'react';
import axios from 'axios';
import { Save } from 'lucide-react';

const API_URL = 'http://localhost:5000/api';

export default function Settings() {
  const [settings, setSettings] = useState({
    companyName: '',
    address: '',
    taxRate: 18
  });
  const [message, setMessage] = useState('');

  useEffect(() => {
    axios.get(`${API_URL}/settings`).then(res => {
      if(res.data) setSettings(res.data);
    });
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    axios.put(`${API_URL}/settings`, settings).then(() => {
      setMessage('Settings saved successfully!');
      setTimeout(() => setMessage(''), 3000);
    });
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-sm text-gray-500 mt-1">Manage your company details and defaults</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Company Name</label>
            <input 
              type="text" 
              required 
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" 
              value={settings.companyName} 
              onChange={e => setSettings({...settings, companyName: e.target.value})} 
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Company Address (Printed on Invoices)</label>
            <textarea 
              rows="3" 
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" 
              value={settings.address} 
              onChange={e => setSettings({...settings, address: e.target.value})} 
            ></textarea>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Default Tax Rate (%)</label>
            <input 
              type="number" 
              step="0.1" 
              className="w-32 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" 
              value={settings.taxRate} 
              onChange={e => setSettings({...settings, taxRate: parseFloat(e.target.value)})} 
            />
          </div>

          <div className="pt-4 flex items-center gap-4">
            <button type="submit" className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm">
              <Save className="w-4 h-4" /> Save Changes
            </button>
            {message && <span className="text-sm text-green-600 font-medium">{message}</span>}
          </div>

        </form>
      </div>
    </div>
  );
}
