import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ShoppingCart,
  Package,
  Users,
  TrendingUp,
  Layers,
  Flag,
  Shield,
  Activity,
  AlertCircle,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function DeveloperDashboard() {
  const [stats, setStats] = useState({
    orders: 0,
    products: 0,
    customers: 0,
    revenue: 0,
    pendingOrders: 0,
    lowStock: 0,
  });
  const [storeStatus, setStoreStatus] = useState('open');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [{ count: orders }, { count: products }, { count: customers }, { data: orderData }, { data: lowStock }, { data: statusRow }] =
        await Promise.all([
          supabase.from('orders').select('*', { count: 'exact', head: true }),
          supabase.from('products').select('*', { count: 'exact', head: true }).eq('is_active', true),
          supabase.from('profiles').select('*', { count: 'exact', head: true }),
          supabase.from('orders').select('total, status'),
          supabase.from('products').select('name, stock, low_stock_threshold').eq('is_active', true).lt('stock', 10),
          supabase.from('dev_settings').select('value').eq('key', 'store_status').maybeSingle(),
        ]);

      const revenue = (orderData || []).reduce((s, o: any) => s + (o.total || 0), 0);
      const pending = (orderData || []).filter((o: any) => !['Delivered', 'Cancelled'].includes(o.status)).length;

      setStats({
        orders: orders || 0,
        products: products || 0,
        customers: customers || 0,
        revenue,
        pendingOrders: pending,
        lowStock: (lowStock || []).length,
      });
      setStoreStatus(statusRow?.value || 'open');
      setLoading(false);
    })();
  }, []);

  const cards = [
    { label: 'Total Orders', value: stats.orders, icon: ShoppingCart, color: 'text-blue-400', to: '/developer/orders' },
    { label: 'Active Products', value: stats.products, icon: Package, color: 'text-green-400', to: '/developer/products' },
    { label: 'Customers', value: stats.customers, icon: Users, color: 'text-orange-400', to: '/developer/customers' },
    { label: 'Revenue', value: `₹${stats.revenue.toLocaleString('en-IN')}`, icon: TrendingUp, color: 'text-emerald-400', to: '/developer/analytics' },
    { label: 'Pending Orders', value: stats.pendingOrders, icon: AlertCircle, color: 'text-yellow-400', to: '/developer/orders' },
    { label: 'Low Stock Items', value: stats.lowStock, icon: Package, color: 'text-red-400', to: '/developer/inventory' },
  ];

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
        <h1 className="text-xl font-bold text-white">Developer Control Center</h1>
        <p className="mt-1 text-sm text-gray-500">Overview of Cake n Gifts system</p>
      </div>

      {/* Store status banner */}
      <div
        className={`mb-6 flex items-center gap-3 rounded-xl border p-4 ${
          storeStatus === 'open'
            ? 'border-green-500/20 bg-green-500/5'
            : storeStatus === 'maintenance'
            ? 'border-yellow-500/20 bg-yellow-500/5'
            : 'border-red-500/20 bg-red-500/5'
        }`}
      >
        {storeStatus === 'open' ? (
          <CheckCircle2 className="h-5 w-5 text-green-400" />
        ) : (
          <XCircle className="h-5 w-5 text-yellow-400" />
        )}
        <div>
          <p className="text-sm font-semibold text-white">
            Store Status: {storeStatus === 'open' ? 'Open' : storeStatus === 'maintenance' ? 'Under Maintenance' : 'Closed'}
          </p>
          <p className="text-xs text-gray-500">
            {storeStatus === 'open'
              ? 'Customers can browse and place orders normally.'
              : 'Some functionality may be restricted.'}
          </p>
        </div>
      </div>

      {/* Stats grid */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card, i) => (
          <motion.div
            key={card.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <Link
              to={card.to}
              className="block rounded-xl border border-gray-800 bg-gray-900/50 p-5 transition hover:border-gray-700"
            >
              <div className="flex items-center justify-between">
                <card.icon className={`h-6 w-6 ${card.color}`} />
                <span className="text-2xl font-bold text-white">{card.value}</span>
              </div>
              <p className="mt-2 text-xs text-gray-500">{card.label}</p>
            </Link>
          </motion.div>
        ))}
      </div>

      {/* Quick actions */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          to="/developer/homepage"
          className="flex items-center gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 transition hover:border-gray-700"
        >
          <Layers className="h-5 w-5 text-green-400" />
          <div>
            <p className="text-sm font-semibold text-white">Homepage Builder</p>
            <p className="text-xs text-gray-500">Manage homepage sections</p>
          </div>
        </Link>
        <Link
          to="/developer/features"
          className="flex items-center gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 transition hover:border-gray-700"
        >
          <Flag className="h-5 w-5 text-blue-400" />
          <div>
            <p className="text-sm font-semibold text-white">Feature Manager</p>
            <p className="text-xs text-gray-500">Toggle and configure features</p>
          </div>
        </Link>
        <Link
          to="/developer/health"
          className="flex items-center gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 transition hover:border-gray-700"
        >
          <Shield className="h-5 w-5 text-orange-400" />
          <div>
            <p className="text-sm font-semibold text-white">System Health</p>
            <p className="text-xs text-gray-500">Check all system statuses</p>
          </div>
        </Link>
        <Link
          to="/developer/settings"
          className="flex items-center gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 transition hover:border-gray-700"
        >
          <Activity className="h-5 w-5 text-emerald-400" />
          <div>
            <p className="text-sm font-semibold text-white">Store Settings</p>
            <p className="text-xs text-gray-500">Configure business settings</p>
          </div>
        </Link>
        <Link
          to="/developer/docs"
          className="flex items-center gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 transition hover:border-gray-700"
        >
          <Package className="h-5 w-5 text-purple-400" />
          <div>
            <p className="text-sm font-semibold text-white">Documentation</p>
            <p className="text-xs text-gray-500">Architecture & API reference</p>
          </div>
        </Link>
        <Link
          to="/developer/audit"
          className="flex items-center gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 transition hover:border-gray-700"
        >
          <Shield className="h-5 w-5 text-red-400" />
          <div>
            <p className="text-sm font-semibold text-white">Audit Logs</p>
            <p className="text-xs text-gray-500">Track admin actions</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
