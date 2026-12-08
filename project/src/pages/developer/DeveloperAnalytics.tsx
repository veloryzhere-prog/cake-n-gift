import { Link } from 'react-router-dom';
import { BarChart3, TrendingUp, ShoppingCart, Package, Users, ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';

export default function DeveloperAnalytics() {
  const [data, setData] = useState({
    totalRevenue: 0,
    totalOrders: 0,
    deliveredOrders: 0,
    cancelledOrders: 0,
    activeProducts: 0,
    totalCustomers: 0,
    avgOrderValue: 0,
  });
  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [{ data: orders }, { count: products }, { count: customers }, { data: items }] = await Promise.all([
        supabase.from('orders').select('total, status'),
        supabase.from('products').select('*', { count: 'exact', head: true }).eq('is_active', true),
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('order_items').select('name, quantity, price'),
      ]);

      const allOrders = orders || [];
      const valid = allOrders.filter((o: any) => o.status !== 'Cancelled');
      const revenue = valid.reduce((s: number, o: any) => s + (o.total || 0), 0);
      const delivered = allOrders.filter((o: any) => o.status === 'Delivered').length;
      const cancelled = allOrders.filter((o: any) => o.status === 'Cancelled').length;

      setData({
        totalRevenue: revenue,
        totalOrders: allOrders.length,
        deliveredOrders: delivered,
        cancelledOrders: cancelled,
        activeProducts: products || 0,
        totalCustomers: customers || 0,
        avgOrderValue: valid.length > 0 ? Math.round(revenue / valid.length) : 0,
      });

      // Aggregate top products by quantity sold
      const productMap: Record<string, { name: string; qty: number; revenue: number }> = {};
      (items || []).forEach((item: any) => {
        const key = item.name;
        if (!productMap[key]) productMap[key] = { name: item.name, qty: 0, revenue: 0 };
        productMap[key].qty += item.quantity;
        productMap[key].revenue += item.price * item.quantity;
      });
      setTopProducts(Object.values(productMap).sort((a, b) => b.qty - a.qty).slice(0, 10));
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  const cards = [
    { label: 'Total Revenue', value: formatPrice(data.totalRevenue), icon: TrendingUp, color: 'text-green-400' },
    { label: 'Total Orders', value: data.totalOrders, icon: ShoppingCart, color: 'text-blue-400' },
    { label: 'Avg Order Value', value: formatPrice(data.avgOrderValue), icon: BarChart3, color: 'text-emerald-400' },
    { label: 'Delivered', value: data.deliveredOrders, icon: Package, color: 'text-green-400' },
    { label: 'Cancelled', value: data.cancelledOrders, icon: ShoppingCart, color: 'text-red-400' },
    { label: 'Active Products', value: data.activeProducts, icon: Package, color: 'text-orange-400' },
    { label: 'Customers', value: data.totalCustomers, icon: Users, color: 'text-purple-400' },
  ];

  return (
    <div>
      <div className="mb-6">
        <Link to="/developer" className="mb-3 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-white">
          <ArrowLeft className="h-3 w-3" /> Back to Dashboard
        </Link>
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <BarChart3 className="h-5 w-5 text-green-400" /> Analytics
        </h1>
        <p className="mt-1 text-sm text-gray-500">Real data from the database — no fabricated metrics</p>
      </div>

      {/* Stats */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card, i) => (
          <div key={card.label} className="rounded-xl border border-gray-800 bg-gray-900/50 p-5">
            <card.icon className={`h-6 w-6 ${card.color}`} />
            <p className="mt-3 text-2xl font-bold text-white">{card.value}</p>
            <p className="mt-1 text-xs text-gray-500">{card.label}</p>
          </div>
        ))}
      </div>

      {/* Top products */}
      <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-5">
        <h2 className="mb-4 text-sm font-bold text-white">Best Selling Products (by quantity)</h2>
        {topProducts.length === 0 ? (
          <p className="py-8 text-center text-sm text-gray-600">No sales data yet.</p>
        ) : (
          <div className="space-y-2">
            {topProducts.map((p, i) => (
              <div key={i} className="flex items-center gap-3 rounded-lg border border-gray-800 p-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-800 text-xs font-bold text-gray-400">
                  {i + 1}
                </span>
                <div className="flex-1">
                  <p className="text-sm font-medium text-white">{p.name}</p>
                  <p className="text-xs text-gray-500">{p.qty} sold</p>
                </div>
                <span className="text-sm font-medium text-green-400">{formatPrice(p.revenue)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
