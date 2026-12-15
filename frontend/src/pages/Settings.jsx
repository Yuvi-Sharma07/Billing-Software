import { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import { api, showError } from '../lib/api';

export default function Settings() {
  const [settings, setSettings] = useState({
    companyName: '',
    address: '',
    taxRate: '18'
  });
  const [message, setMessage] = useState('');

  useEffect(() => {
    api.get('/settings').then(res => {
      if (res.data) {
        setSettings({
          companyName: res.data.companyName ?? '',
          address: res.data.address ?? '',
          taxRate: String(res.data.taxRate ?? 18)
        });
      }
    }).catch(err => showError(err, 'Could not load settings.'));
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    api.put('/settings', settings).then(() => {
      setMessage('Settings saved successfully!');
      setTimeout(() => setMessage(''), 3000);
    }).catch(err => showError(err, 'Could not save settings.'));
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
            <label className="block text-sm font-medium text-gray-700 mb-1">Default Tax Rate (%) (used for new invoices)</label>
            <input 
              type="number" 
              step="0.01" 
              min="0"
              required
              className="w-32 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" 
              value={settings.taxRate} 
              onChange={e => setSettings({...settings, taxRate: e.target.value})} 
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
