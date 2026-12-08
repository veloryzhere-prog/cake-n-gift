import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  Clock3,
  IndianRupee,
  Package,
  Plus,
  ShoppingCart,
  Star,
  Truck,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import type { Order, Product } from '@/lib/types';
import { useStore } from '@/store/StoreContext';

type DashboardOrder = Pick<Order, 'id' | 'order_number' | 'created_at' | 'total' | 'status'>;
type DailyPoint = { day: string; date: string; revenue: number; orders: number };

const initialStats = {
  todayOrders: 0,
  todayRevenue: 0,
  totalCustomers: 0,
  totalProducts: 0,
  pendingOrders: 0,
  confirmedOrders: 0,
  preparingOrders: 0,
  readyOrders: 0,
  outForDelivery: 0,
  deliveredOrders: 0,
  cancelledOrders: 0,
  totalRevenue: 0,
  staff: 0,
  deliveryBoys: 0,
  lowStock: 0,
};

function getLastSevenDays(orders: { total: number; status: string; created_at: string }[]): DailyPoint[] {
  const days: DailyPoint[] = [];
  const byDate = new Map<string, DailyPoint>();
  const formatter = new Intl.DateTimeFormat('en-IN', { weekday: 'short' });
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - offset);
    const key = date.toDateString();
    const point = { day: formatter.format(date), date: date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), revenue: 0, orders: 0 };
    days.push(point);
    byDate.set(key, point);
  }
  for (const order of orders) {
    if (order.status === 'Cancelled' || order.status === 'Rejected') continue;
    const point = byDate.get(new Date(order.created_at).toDateString());
    if (!point) continue;
    point.revenue += Number(order.total || 0);
    point.orders += 1;
  }
  return days;
}

export default function AdminDashboard() {
  const { hasPermission } = useStore();
  const canReadOrders = hasPermission('orders.read');
  const canReadProducts = hasPermission('catalogue.read');
  const canReadInventory = hasPermission('inventory.read');
  const canReadAnalytics = hasPermission('analytics.read');
  const [stats, setStats] = useState(initialStats);
  const [recentOrders, setRecentOrders] = useState<DashboardOrder[]>([]);
  const [topProducts, setTopProducts] = useState<Product[]>([]);
  const [weeklyData, setWeeklyData] = useState<DailyPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [snapshotResult, productResult, ordersResult] = await Promise.all([
        supabase.rpc('get_dashboard_snapshot'),
        canReadProducts
          ? supabase.from('products').select('*').eq('is_active', true).order('rating', { ascending: false }).limit(20)
          : Promise.resolve({ data: [], error: null }),
        canReadOrders
          ? supabase.from('orders').select('total,status,created_at').order('created_at', { ascending: false }).gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
          : Promise.resolve({ data: [], error: null }),
      ]);
      const queryError = snapshotResult.error || productResult.error || ordersResult.error;
      if (queryError) throw queryError;

      const data = (snapshotResult.data || {}) as Record<string, unknown>;
      const numeric = (key: string) => Number(data[key] || 0);
      setStats({
        todayOrders: numeric('todayOrders'),
        todayRevenue: numeric('todayRevenue'),
        totalCustomers: numeric('customers'),
        totalProducts: numeric('products'),
        pendingOrders: numeric('pendingOrders'),
        confirmedOrders: numeric('confirmedOrders'),
        preparingOrders: numeric('preparingOrders'),
        readyOrders: numeric('readyOrders'),
        outForDelivery: numeric('outForDelivery'),
        deliveredOrders: numeric('deliveredOrders'),
        cancelledOrders: numeric('cancelledOrders'),
        totalRevenue: numeric('totalRevenue'),
        staff: numeric('staff'),
        deliveryBoys: numeric('deliveryBoys'),
        lowStock: numeric('lowStock'),
      });
      setRecentOrders(Array.isArray(data.recentOrders) ? data.recentOrders as DashboardOrder[] : []);
      setTopProducts(((productResult.data || []) as Product[]).filter((product) => product.is_bestseller || product.rating > 0).slice(0, 5));
      setWeeklyData(getLastSevenDays((ordersResult.data || []) as { total: number; status: string; created_at: string }[]));
      setUpdatedAt(new Date());
      setError('');
    } catch (cause) {
      console.error('Failed to load admin dashboard', cause);
      setError('Dashboard data could not be loaded. Check the admin data connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [canReadOrders, canReadProducts]);

  useEffect(() => { void loadDashboard(); }, [loadDashboard]);

  const maxRevenue = useMemo(() => Math.max(...weeklyData.map((point) => point.revenue), 1), [weeklyData]);
  const weekOrders = weeklyData.reduce((total, point) => total + point.orders, 0);
  const weekRevenue = weeklyData.reduce((total, point) => total + point.revenue, 0);
  const operationalTasks = [
    { label: 'New orders', value: stats.pendingOrders, hint: 'Awaiting confirmation', to: '/admin/orders?status=Pending', icon: Clock3, tone: 'amber', visible: canReadOrders },
    { label: 'In the kitchen', value: stats.preparingOrders, hint: 'Food orders being prepared', to: '/admin/orders?status=Preparing', icon: Package, tone: 'blue', visible: canReadOrders },
    { label: 'Ready to dispatch', value: stats.readyOrders, hint: 'Waiting for fulfilment', to: '/admin/orders?status=Ready%20for%20Delivery', icon: Truck, tone: 'violet', visible: canReadOrders },
    { label: 'Low stock', value: stats.lowStock, hint: 'At or below reorder threshold', to: '/admin/inventory', icon: AlertTriangle, tone: 'rose', visible: canReadInventory },
  ];
  const primaryMetrics = [
    { label: "Today's revenue", value: formatPrice(stats.todayRevenue), detail: 'Net of cancelled and rejected orders', icon: IndianRupee, tone: 'green' },
    { label: "Today's orders", value: stats.todayOrders.toLocaleString('en-IN'), detail: `${stats.pendingOrders} pending confirmation`, icon: ShoppingCart, tone: 'blue' },
    { label: 'Active menu items', value: stats.totalProducts.toLocaleString('en-IN'), detail: `${stats.lowStock} low-stock alerts`, icon: Package, tone: 'amber' },
    { label: 'Customers', value: stats.totalCustomers.toLocaleString('en-IN'), detail: `${stats.staff} active staff accounts`, icon: Users, tone: 'violet' },
  ];

  return (
    <div className="admin-dashboard ds-page">
      <div className="admin-dashboard-heading">
        <div>
          <p className="ds-eyebrow">Kitchen & commerce centre</p>
          <h1 className="admin-page-title">Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}</h1>
          <p className="admin-page-description">Here is the operational picture for Cake n Gifts today.</p>
        </div>
        <div className="admin-dashboard-actions">
          {updatedAt && <span className="admin-page-meta">Updated {updatedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>}
          <button type="button" onClick={() => void loadDashboard()} disabled={loading} className="admin-button-secondary" aria-label="Refresh dashboard">
            <BarChart3 size={15} /> {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && <div role="alert" className="admin-alert-error"><AlertTriangle size={17} /> <span>{error}</span><button type="button" onClick={() => void loadDashboard()}>Try again</button></div>}

      <section className="admin-metric-grid" aria-label="Business summary">
        {primaryMetrics.map((metric, index) => (
          <motion.article key={metric.label} className="admin-metric-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.045 }}>
            <span className={`admin-metric-icon tone-${metric.tone}`}><metric.icon size={18} /></span>
            <p className="admin-metric-label">{metric.label}</p>
            <p className="admin-metric-value">{loading || error ? '—' : metric.value}</p>
            <p className="admin-metric-detail">{metric.detail}</p>
          </motion.article>
        ))}
      </section>

      <section className="admin-dashboard-section">
        <div className="admin-section-heading"><div><h2>Operational priorities</h2><p>Work queues and exceptions that may need attention.</p></div><span className="admin-section-kicker">Live snapshot</span></div>
        <div className="admin-task-grid">
          {operationalTasks.filter((task) => task.visible).map((task) => (
            <Link key={task.label} to={task.to} className={`admin-task-card tone-border-${task.tone}`}>
              <span className={`admin-task-icon tone-${task.tone}`}><task.icon size={17} /></span>
              <span className="admin-task-copy"><strong>{task.label}</strong><small>{task.hint}</small></span>
              <strong className="admin-task-value">{loading || error ? '—' : task.value.toLocaleString('en-IN')}</strong>
              <ArrowRight size={15} className="admin-task-arrow" />
            </Link>
          ))}
        </div>
      </section>

      <section className="admin-dashboard-section admin-dashboard-main-grid">
        <div className="admin-panel admin-revenue-panel">
          <div className="admin-section-heading"><div><h2>Revenue trend</h2><p>Last seven calendar days · Excludes cancelled and rejected orders</p></div><span className="admin-panel-total">{loading || error ? '—' : formatPrice(weekRevenue)}</span></div>
          {loading ? <div className="admin-chart-skeleton" /> : error ? <p className="admin-empty-state">Revenue data is unavailable.</p> : (
            <div className="admin-chart" role="img" aria-label={`Revenue over the last seven days. ${weekOrders} orders and ${formatPrice(weekRevenue)} total revenue.`}>
              {weeklyData.map((point) => (
                <div key={`${point.day}-${point.date}`} className="admin-chart-column">
                  <span className="admin-chart-tooltip">{point.revenue ? formatPrice(point.revenue) : 'No revenue'}</span>
                  <div className="admin-chart-track"><motion.div className="admin-chart-bar" initial={{ height: 0 }} animate={{ height: `${point.revenue > 0 ? Math.max(7, (point.revenue / maxRevenue) * 100) : 2}%` }} transition={{ duration: 0.45 }} /></div>
                  <span className="admin-chart-day">{point.day}</span>
                  <span className="admin-chart-date">{point.date}</span>
                </div>
              ))}
            </div>
          )}
          <div className="admin-chart-footer"><span>{loading || error ? '—' : `${weekOrders} orders this week`}</span><span>{loading || error ? '—' : formatPrice(weekRevenue)} total</span></div>
        </div>

        <div className="admin-panel admin-quick-actions-panel">
          <div className="admin-section-heading"><div><h2>Quick actions</h2><p>Go directly to a daily workspace.</p></div></div>
          <div className="admin-quick-actions-list">
            {canReadOrders && <Link to="/admin/orders"><span className="tone-blue"><ShoppingCart size={17} /></span><strong>Review orders</strong><ArrowUpRight size={15} /></Link>}
            {canReadProducts && <Link to="/admin/products"><span className="tone-green"><Plus size={17} /></span><strong>Manage products</strong><ArrowUpRight size={15} /></Link>}
            {canReadInventory && <Link to="/admin/inventory"><span className="tone-amber"><Boxes size={17} /></span><strong>Check inventory</strong><ArrowUpRight size={15} /></Link>}
            {canReadAnalytics && <Link to="/admin/analytics"><span className="tone-violet"><BarChart3 size={17} /></span><strong>View analytics</strong><ArrowUpRight size={15} /></Link>}
          </div>
          <div className="admin-dashboard-note"><CheckCircle2 size={15} /><span>Access is based on your assigned permissions. Restricted workspaces stay hidden.</span></div>
        </div>
      </section>

      {(canReadOrders || canReadProducts) && (
        <section className="admin-dashboard-section admin-dashboard-main-grid">
          {canReadOrders && (
            <div className="admin-panel">
              <div className="admin-section-heading"><div><h2>Recent orders</h2><p>Latest customer purchases and fulfilment status.</p></div><Link to="/admin/orders" className="admin-panel-link">View all <ArrowRight size={14} /></Link></div>
              {loading ? <div className="admin-list-skeleton">{[1, 2, 3, 4].map((n) => <span key={n} />)}</div> : recentOrders.length === 0 ? <p className="admin-empty-state">No recent orders found.</p> : (
                <div className="admin-recent-orders">
                  {recentOrders.slice(0, 6).map((order) => (
                    <Link key={order.id} to={`/admin/orders?q=${encodeURIComponent(order.order_number)}`} className="admin-recent-order-row">
                      <span className="admin-order-initial"><ShoppingCart size={15} /></span>
                      <span className="admin-order-meta"><strong>#{order.order_number}</strong><small>{new Date(order.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>
                      <span className="admin-order-total">{formatPrice(order.total)}</span>
                      <span className={`admin-status-pill status-${order.status.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{order.status}</span>
                      <ArrowDownRight size={14} className="admin-row-arrow" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {canReadProducts && (
            <div className="admin-panel">
              <div className="admin-section-heading"><div><h2>Product performance</h2><p>Highly rated and featured catalogue items.</p></div><Link to="/admin/products" className="admin-panel-link">Catalogue <ArrowRight size={14} /></Link></div>
              {loading ? <div className="admin-list-skeleton">{[1, 2, 3, 4].map((n) => <span key={n} />)}</div> : topProducts.length === 0 ? <p className="admin-empty-state">No featured product data is available.</p> : (
                <div className="admin-top-products">
                  {topProducts.map((product) => (
                    <div key={product.id} className="admin-top-product-row">
                      {product.image ? <img src={product.image} alt="" loading="lazy" /> : <span className="admin-product-placeholder"><Package size={17} /></span>}
                      <span className="admin-product-copy"><strong>{product.name}</strong><small>{product.brand || 'Cake n Gifts'} · {formatPrice(product.price)}</small></span>
                      <span className="admin-product-rating"><Star size={12} fill="currentColor" /> {Number(product.rating || 0).toFixed(1)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
