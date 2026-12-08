import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { motion } from 'framer-motion';
import { TrendingUp, Package, ShoppingCart, IndianRupee } from 'lucide-react';

type DayMetric = { key: string; label: string; orders: number };
type CategoryMetric = { name: string; count: number };
type RecentOrder = { total: number; status: string; created_at: string };
type CategoryProductRow = { categories: { name: string } | { name: string }[] | null };

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getLastSevenDays(): DayMetric[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    return {
      key: localDateKey(date),
      label: date.toLocaleDateString('en-IN', { weekday: 'short' }),
      orders: 0,
    };
  });
}

export default function AdminAnalytics() {
  const [stats, setStats] = useState({ totalOrders: 0, orderValue: 0, totalProducts: 0, avgOrder: 0 });
  const [categoryStats, setCategoryStats] = useState<CategoryMetric[]>([]);
  const [dailyOrders, setDailyOrders] = useState<DayMetric[]>(getLastSevenDays);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadAnalytics = async () => {
      const days = getLastSevenDays();
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - 6);

      const [
        { data: orders, error: ordersError },
        { data: products, error: productsError },
        { count: totalProducts, error: productCountError },
      ] = await Promise.all([
        supabase
          .from('orders')
          .select('total,status,created_at')
          .gte('created_at', start.toISOString())
          .order('created_at'),
        supabase.from('products').select('categories(name)'),
        supabase.from('products').select('id', { count: 'exact', head: true }),
      ]);

      const queryError = ordersError || productsError || productCountError;
      if (queryError) {
        console.error('Could not load analytics data', queryError);
        if (active) {
          setError('Analytics could not be loaded. Check the admin data connection and try again.');
          setLoading(false);
        }
        return;
      }

      const recentOrders = (orders || []) as RecentOrder[];
      const dailyOrderCounts = new Map(days.map((day) => [day.key, 0]));
      recentOrders.forEach((order) => {
        const key = localDateKey(new Date(order.created_at));
        dailyOrderCounts.set(key, (dailyOrderCounts.get(key) || 0) + 1);
      });
      const chartDays = days.map((day) => ({
        ...day,
        orders: dailyOrderCounts.get(day.key) || 0,
      }));
      const activeOrders = recentOrders.filter(
        (order) => order.status !== 'Cancelled' && order.status !== 'Rejected',
      );
      const orderValue = activeOrders.reduce((sum, order) => sum + Number(order.total), 0);

      const categoryCounts = new Map<string, number>();
      ((products || []) as CategoryProductRow[]).forEach((product) => {
        const category = Array.isArray(product.categories)
          ? product.categories[0]
          : product.categories;
        const name = category?.name || 'Uncategorized';
        categoryCounts.set(name, (categoryCounts.get(name) || 0) + 1);
      });

      if (!active) return;
      setStats({
        totalOrders: recentOrders.length,
        orderValue,
        totalProducts: totalProducts || 0,
        avgOrder: activeOrders.length ? orderValue / activeOrders.length : 0,
      });
      setDailyOrders(chartDays);
      setCategoryStats(
        Array.from(categoryCounts, ([name, count]) => ({ name, count }))
          .sort((left, right) => right.count - left.count),
      );
      setLoading(false);
    };

    void loadAnalytics().catch((cause: unknown) => {
      console.error('Could not load analytics data', cause);
      if (active) {
        setError('Analytics could not be loaded. Check the admin data connection and try again.');
        setLoading(false);
      }
    });

    return () => { active = false; };
  }, []);

  const maxCount = Math.max(...categoryStats.map((category) => category.count), 1);
  const maxDailyOrders = Math.max(...dailyOrders.map((day) => day.orders), 1);

  return (
    <div>
      <h1 className="mb-2 text-2xl font-bold text-gray-900">Analytics</h1>
      <p className="mb-6 text-sm text-gray-500">Live store data for the last seven days unless noted.</p>

      {error && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Orders · 7 days', value: stats.totalOrders, icon: ShoppingCart, color: 'bg-blue-50 text-blue-600' },
          { label: 'Order value · 7 days', value: formatPrice(stats.orderValue), icon: IndianRupee, color: 'bg-green-50 text-green-600' },
          { label: 'Total Products', value: stats.totalProducts, icon: Package, color: 'bg-orange-50 text-orange-600' },
          { label: 'Avg order · 7 days', value: formatPrice(stats.avgOrder), icon: TrendingUp, color: 'bg-purple-50 text-purple-600' },
        ].map((card, index) => (
          <motion.div key={card.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} className="rounded-2xl bg-white p-4 ring-1 ring-gray-100 shadow-sm">
            <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.color}`}><card.icon className="h-5 w-5" /></div>
            <div className="mt-3 text-2xl font-bold text-gray-900">{loading ? '—' : card.value}</div>
            <div className="text-xs text-gray-500">{card.label}</div>
          </motion.div>
        ))}
      </div>

      <div className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm">
        <h2 className="mb-4 font-bold text-gray-900">Category Distribution</h2>
        {loading ? (
          <div className="space-y-3">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-8 animate-pulse rounded-lg bg-gray-100" />)}</div>
        ) : categoryStats.length === 0 ? (
          <p className="text-sm text-gray-500">No category data is available yet.</p>
        ) : (
          <div className="space-y-3">
            {categoryStats.map((category, index) => (
              <div key={category.name} className="flex items-center gap-3">
                <span className="w-40 truncate text-sm text-gray-600">{category.name}</span>
                <div className="flex-1">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${(category.count / maxCount) * 100}%` }} transition={{ delay: index * 0.05 }} className="h-6 rounded-lg bg-gradient-to-r from-green-500 to-green-400" />
                </div>
                <span className="text-sm font-bold text-gray-800">{category.count}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm">
        <h2 className="mb-1 font-bold text-gray-900">Orders Overview</h2>
        <p className="mb-4 text-xs text-gray-500">Orders placed per day · last seven days</p>
        {loading ? (
          <div className="h-40 animate-pulse rounded-lg bg-gray-100" />
        ) : (
          <div className="flex h-40 items-end gap-2" role="img" aria-label="Daily order counts for the last seven days">
            {dailyOrders.map((day) => (
              <div key={day.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                <span className="text-xs text-gray-600">{day.orders}</span>
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${day.orders === 0 ? 0 : Math.max((day.orders / maxDailyOrders) * 100, 5)}%` }}
                  transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                  className="w-full rounded-t-lg bg-gradient-to-t from-blue-500 to-blue-300"
                />
                <span className="text-xs text-gray-500">{day.label}</span>
              </div>
            ))}
          </div>
        )}
        {!loading && !error && (
          <p className="mt-3 text-center text-xs text-gray-500">
            {stats.totalOrders} orders · {formatPrice(stats.orderValue)} order value (excluding cancelled and rejected)
          </p>
        )}
      </div>
    </div>
  );
}
