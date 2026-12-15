import { useEffect, useState } from 'react';
import { IndianRupee, Users, Package, CreditCard } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, errorMessage, formatDay } from '../lib/api';

export default function Dashboard() {
  const [data, setData] = useState({
    revenue: 0,
    clients: 0,
    todayPickups: 0,
    pendingPayments: 0,
    recentActivity: []
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/dashboard').then(res => {
      setData(res.data);
    }).catch(err => {
      console.error(err);
      setError(errorMessage(err, 'Could not load the dashboard.'));
    }).finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-8 text-center text-gray-500">Loading Dashboard...</div>;
  if (error) return <div className="p-8 text-center text-red-600">{error}</div>;

  const stats = [
    { label: 'Total Revenue', value: `₹${data.revenue.toLocaleString()}`, icon: IndianRupee, color: 'bg-green-50 text-green-600' },
    { label: 'Total Clients', value: data.clients, icon: Users, color: 'bg-blue-50 text-blue-600' },
    { label: "Today's Pickups", value: data.todayPickups, icon: Package, color: 'bg-purple-50 text-purple-600' },
    { label: 'Pending Payments', value: `₹${data.pendingPayments.toLocaleString()}`, icon: CreditCard, color: 'bg-orange-50 text-orange-600' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <Link to="/pickups" className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm">
          + New Pickup
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <div key={i} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4">
              <div className={`p-3 rounded-xl ${stat.color}`}>
                <Icon className="w-6 h-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-gray-500">{stat.label}</p>
                <p className="text-2xl font-bold text-gray-900 mt-1">{stat.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-6 py-5 border-b border-gray-100">
          <h2 className="text-lg font-bold text-gray-900">Recent Pickups</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-600">
            <thead className="bg-gray-50/50 text-gray-500 font-medium">
              <tr>
                <th className="px-6 py-3">Date</th>
                <th className="px-6 py-3">C-Note Number</th>
                <th className="px-6 py-3">Client</th>
                <th className="px-6 py-3">Destination</th>
                <th className="px-6 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.recentActivity.length === 0 ? (
                <tr>
                  <td colSpan="5" className="px-6 py-8 text-center text-gray-400">No recent activity</td>
                </tr>
              ) : (
                data.recentActivity.map((pickup) => (
                  <tr key={pickup.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-4">{formatDay(pickup.date)}</td>
                    <td className="px-6 py-4 font-medium text-gray-900">{pickup.cNoteNumber}</td>
                    <td className="px-6 py-4">{pickup.client?.name}</td>
                    <td className="px-6 py-4">{pickup.destinationCity}, {pickup.destinationState}</td>
                    <td className="px-6 py-4 text-right font-medium text-gray-900">₹{pickup.amount}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
