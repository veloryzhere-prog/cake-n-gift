import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingCart, Package, TrendingUp, Users, ArrowLeft, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';

export default function DeveloperOrders() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      setOrders(data || []);
      setLoading(false);
    })();
  }, []);

  const filtered = orders.filter((o) => {
    if (filter !== 'all' && o.status !== filter) return false;
    if (search && !o.order_number?.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const totalRevenue = orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((s, o) => s + (o.total || 0), 0);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link to="/developer" className="mb-3 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-white">
          <ArrowLeft className="h-3 w-3" /> Back to Dashboard
        </Link>
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <ShoppingCart className="h-5 w-5 text-green-400" /> Orders
        </h1>
        <p className="mt-1 text-sm text-gray-500">{orders.length} total orders · Revenue: {formatPrice(totalRevenue)}</p>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order number..."
            className="dev-input pl-10"
          />
        </div>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="dev-select w-auto">
          <option value="all">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Confirmed">Confirmed</option>
          <option value="Preparing">Preparing</option>
          <option value="Packed">Packed</option>
          <option value="Out for Delivery">Out for Delivery</option>
          <option value="Delivered">Delivered</option>
          <option value="Cancelled">Cancelled</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-gray-800">
        <table className="w-full text-sm">
          <thead className="bg-gray-900/80 text-xs text-gray-500">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Order #</th>
              <th className="px-4 py-3 text-left font-medium">Date</th>
              <th className="px-4 py-3 text-left font-medium">Status</th>
              <th className="px-4 py-3 text-left font-medium">Payment</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-gray-600">No orders found.</td>
              </tr>
            ) : (
              filtered.map((o) => (
                <tr key={o.id} className="transition hover:bg-gray-900/30">
                  <td className="px-4 py-3 font-mono text-xs text-white">#{o.order_number}</td>
                  <td className="px-4 py-3 text-xs text-gray-400">
                    {new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      o.status === 'Delivered' ? 'bg-green-500/10 text-green-400' :
                      o.status === 'Cancelled' ? 'bg-red-500/10 text-red-400' :
                      'bg-yellow-500/10 text-yellow-400'
                    }`}>{o.status}</span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-400">{o.payment_method}</td>
                  <td className="px-4 py-3 text-right font-medium text-white">{formatPrice(o.total)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
