import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Package, Truck, MapPin, ArrowLeft, RefreshCw, X, AlertCircle, Ban, MessageCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import type { Order, OrderItem } from '@/lib/types';

type DeliveryTimelineEvent = { id: string; title: string; description: string | null; location: string | null; occurred_at: string; event_code: string };
import { formatPrice } from '@/lib/utils';
import OrderProgress from '@/components/restaurant/OrderProgress';

const TIMELINE = [
  { key: 'Pending', label: 'Order received', icon: CheckCircle2 },
  { key: 'Confirmed', label: 'Order Confirmed', icon: CheckCircle2 },
  { key: 'Preparing', label: 'Kitchen preparing', icon: Package },
  { key: 'Packed', label: 'Packed', icon: Package },
  { key: 'Out for Delivery', label: 'On the way', icon: Truck },
  { key: 'Delivered', label: 'Delivered', icon: MapPin },
];

const CANCELLABLE_STATUSES = ['Pending', 'Confirmed', 'Preparing', 'Packed'];
const STATUS_STEP: Record<Order['status'], number> = {
  Pending: 0,
  Confirmed: 1,
  Preparing: 2,
  Packed: 3,
  'Ready for Delivery': 3,
  Shipped: 4,
  'Out for Delivery': 4,
  Delivered: 5,
  Cancelled: -1,
  Rejected: -1,
};

export default function OrderTracking() {
  const { id } = useParams();
  const { userId, showToast, addToCart } = useStore();
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [deliveryEvents, setDeliveryEvents] = useState<DeliveryTimelineEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    (async () => {
      if (id === 'guest') {
        const data = localStorage.getItem('tds_last_order');
        if (data) {
          const o = JSON.parse(data) as {
            order_number: string;
            total: number;
            payment_method: string;
            address: Order['address'];
            items: Array<Pick<OrderItem, 'name' | 'price' | 'quantity' | 'unit' | 'image'>>;
          };
          setOrder({
            id: 'guest',
            order_number: o.order_number,
            user_id: 'guest',
            status: 'Confirmed',
            subtotal: o.total,
            discount: 0,
            delivery_fee: 0,
            tax: 0,
            total: o.total,
            payment_method: o.payment_method,
            payment_status: 'Pending',
            address: o.address,
            created_at: new Date().toISOString(),
          });
          setItems(o.items.map((item, index) => ({
            ...item,
            id: String(index),
            order_id: 'guest',
            product_id: null,
          })));
        }
        setLoading(false);
        return;
      }
      const { data: ord } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
      setOrder(ord as Order | null);
      if (ord) {
        const [{ data: its }, { data: events }] = await Promise.all([
          supabase.from('order_items').select('*').eq('order_id', id),
          supabase.from('delivery_tracking_events').select('id,title,description,location,occurred_at,event_code').eq('order_id', id).eq('is_customer_visible', true).order('occurred_at', { ascending: false }).limit(30),
        ]);
        setItems(its || []);
        setDeliveryEvents((events || []) as DeliveryTimelineEvent[]);
      }
      setLoading(false);
    })();
  }, [id]);

  // Real-time subscription for order status updates
  useEffect(() => {
    if (!id || id === 'guest' || !order?.id) return;

    const channel = supabase
      .channel(`order-${id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        (payload) => {
          setOrder(payload.new as Order);
        }
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'delivery_tracking_events', filter: `order_id=eq.${id}` }, (payload) => {
        const event = payload.new as DeliveryTimelineEvent & { is_customer_visible?: boolean };
        if (event.is_customer_visible) setDeliveryEvents((current) => [event, ...current.filter((item) => item.id !== event.id)].slice(0, 30));
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, order?.id]);

  const canCancel = order && CANCELLABLE_STATUSES.includes(order.status);
  const isDispatched = order && ['Shipped', 'Out for Delivery', 'Delivered'].includes(order.status);

  const cancelOrder = async () => {
    if (!order || !cancelReason.trim()) return;
    setCancelling(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) {
        showToast('Please login to cancel', 'error');
        return;
      }

      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cancel-order`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({
          order_id: order.id,
          reason: cancelReason.trim(),
        }),
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.error || 'Failed to cancel order');
      }

      setOrder({ ...order, status: 'Cancelled', cancelled_at: new Date().toISOString(), cancellation_reason: cancelReason.trim() });
      showToast('Order cancelled successfully.');
      setShowCancel(false);
      setCancelReason('');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to cancel order', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const reorder = async () => {
    if (!userId) {
      showToast('Please login to reorder', 'info');
      return;
    }
    if (!items.length) return;

    // Fetch current product data to add to cart
    for (const item of items) {
      if (item.product_id) {
        const { data: product } = await supabase
          .from('products')
          .select('*')
          .eq('id', item.product_id)
          .maybeSingle();
        if (product && product.is_active && product.stock > 0) {
          addToCart(product, item.quantity);
        } else if (product) {
          showToast(`${item.name} is no longer available`, 'info');
        }
      }
    }
    showToast('Items added to cart!');
  };

  if (loading) {
    return <div className="ds-page mx-auto max-w-3xl px-4 py-10"><div className="h-64 skeleton rounded-2xl" /></div>;
  }

  if (!order) {
    return (
      <div className="flex flex-col items-center py-20 text-center">
        <h2 className="text-xl font-bold text-gray-800">Order not found</h2>
        <Link to="/orders" className="mt-4 rounded-xl bg-brand-green px-5 py-2 text-sm font-semibold text-white">View Orders</Link>
      </div>
    );
  }

  const isTerminalOrder = order.status === 'Cancelled' || order.status === 'Rejected';
  const activeStep = STATUS_STEP[order.status];

  return (
    <div className="ds-page mx-auto max-w-3xl px-4 py-7">
      <Link to="/orders" className="mb-4 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-green-600">
        <ArrowLeft className="h-4 w-4" /> Back to Orders
      </Link>

      {order.id !== 'guest' && <OrderProgress order={order}/>}
      <div className="ds-card p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">#{order.order_number}</h1>
            <p className="text-sm text-gray-500">
              {new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          </div>
          <motion.span
            key={order.status}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            aria-live="polite"
            className={`rounded-full px-3 py-1 text-sm font-semibold ${
              isTerminalOrder
                ? 'bg-red-100 text-red-700'
                : order.status === 'Delivered'
                ? 'bg-green-100 text-green-700'
                : order.status === 'Shipped' || order.status === 'Out for Delivery'
                ? 'bg-blue-100 text-blue-700'
                : 'bg-green-100 text-green-700'
            }`}
          >
            {order.status}
          </motion.span>
        </div>

        {/* Cancellation notice */}
        {isTerminalOrder && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 rounded-xl bg-red-50 p-4"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-700">This order was {order.status.toLowerCase()}.</p>
                {order.cancelled_at && (
                  <p className="text-xs text-red-500 mt-0.5">
                    Cancelled on {new Date(order.cancelled_at).toLocaleString('en-IN')}
                  </p>
                )}
                {order.cancellation_reason && (
                  <p className="text-xs text-red-600 mt-1">Reason: {order.cancellation_reason}</p>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* Shipping/tracking info */}
        {isDispatched && order.courier && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 rounded-xl bg-blue-50 p-4"
          >
            <div className="flex items-start gap-2">
              <Truck className="h-5 w-5 text-blue-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-blue-700">Shipping Information</p>
                <p className="text-xs text-blue-600 mt-0.5">Courier: {order.courier}</p>
                {order.tracking_number && (
                  <p className="text-xs text-blue-600">Tracking Number: {order.tracking_number}</p>
                )}
                {order.tracking_url && (
                  <a
                    href={order.tracking_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-block text-xs font-semibold text-blue-700 underline"
                  >
                    Track your order →
                  </a>
                )}
                {order.shipped_at && (
                  <p className="text-xs text-blue-500 mt-1">
                    Shipped on {new Date(order.shipped_at).toLocaleString('en-IN')}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* Cancellation unavailable notice for shipped orders */}
        {isDispatched && (
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-gray-50 p-4">
            <Ban className="h-5 w-5 text-gray-400 shrink-0 mt-0.5" />
            <p className="text-sm text-gray-600">
              Cancellation is no longer available because this order has already been shipped.
            </p>
          </div>
        )}

        {deliveryEvents.length > 0 && (
          <section className="mt-6 border-t border-gray-100 pt-5" aria-live="polite">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-bold text-gray-900">Delivery updates</h2><span className="text-xs text-gray-400">Latest first</span></div>
            <div className="space-y-4">
              {deliveryEvents.map((event) => (
                <div key={event.id} className="flex gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600"><MapPin className="h-4 w-4" /></div>
                  <div className="min-w-0"><p className="text-sm font-semibold text-gray-900">{event.title}</p>{event.description && <p className="mt-0.5 text-xs text-gray-600">{event.description}</p>}{event.location && <p className="mt-0.5 text-xs text-gray-500">{event.location}</p>}<p className="mt-1 text-[11px] text-gray-400">{new Date(event.occurred_at).toLocaleString('en-IN')}</p></div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Timeline — only show for non-cancelled orders */}
        {!isTerminalOrder && (
          <div className="mt-6">
            <div className="relative">
              <div className="absolute left-4 top-0 h-full w-0.5 bg-gray-200" />
              <div
                className="absolute left-4 top-0 w-0.5 bg-green-500 transition-all"
                style={{ height: `${(activeStep / (TIMELINE.length - 1)) * 100}%` }}
              />
              <div className="space-y-6">
                {TIMELINE.map((t, i) => (
                  <motion.div
                    key={t.key}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className="relative flex items-center gap-4"
                  >
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full ring-4 ring-white ${
                        i === activeStep ? 'bg-brand-green ring-green-100' : i < activeStep ? 'bg-brand-green' : 'bg-gray-200'
                      }`}
                    >
                      <t.icon className={`h-4 w-4 ${i <= activeStep ? 'text-white' : 'text-gray-400'}`} />
                    </div>
                    <span aria-live={i === activeStep ? 'polite' : undefined} className={`text-sm font-medium ${i <= activeStep ? 'text-gray-900' : 'text-gray-400'}`}>
                      {t.label}{i === activeStep ? ` · ${order.status}` : ''}
                    </span>
                  </motion.div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {order.address && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 ds-card p-5"
        >
          <h2 className="mb-3 flex items-center gap-2 font-bold text-gray-900">
            <MapPin className="h-4 w-4 text-green-600" /> Delivery details
          </h2>
          <p className="text-sm font-semibold text-gray-800">{order.address.name}</p>
          <p className="mt-1 text-sm leading-6 text-gray-600">
            {order.address.address}
            {order.address.landmark ? ` · ${order.address.landmark}` : ''}
            {[order.address.city, order.address.state, order.address.pincode].filter(Boolean).length
              ? `, ${[order.address.city, order.address.state, order.address.pincode].filter(Boolean).join(', ')}`
              : ''}
          </p>
          {order.address.phone && <p className="mt-2 text-xs text-gray-500">Contact: {order.address.phone}</p>}
        </motion.section>
      )}

      {/* Items */}
      <div className="mt-4 ds-card p-5">
        <h3 className="mb-3 font-bold text-gray-900">Order Items</h3>
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.id} className="flex items-center gap-3">
              {it.image && <img src={it.image} alt="" className="h-12 w-12 rounded-lg object-cover" />}
              <div className="flex-1">
                <div className="font-medium text-gray-800">{it.name}</div>
                <div className="text-xs text-gray-500">Qty {it.quantity} · {it.unit}</div>
              </div>
              <span className="font-medium">{formatPrice(it.price * it.quantity)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-1.5 border-t border-gray-100 pt-3 text-sm">
          <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{formatPrice(order.subtotal)}</span></div>
          {order.discount > 0 && <div className="flex justify-between text-green-600"><span>Discount</span><span>-{formatPrice(order.discount)}</span></div>}
          <div className="flex justify-between text-gray-600"><span>Delivery</span><span>{order.delivery_fee === 0 ? 'FREE' : formatPrice(order.delivery_fee)}</span></div>
          <div className="flex justify-between font-bold text-gray-900"><span>Total</span><span>{formatPrice(order.total)}</span></div>
          <div className="flex justify-between text-gray-500"><span>Payment</span><span>{order.payment_method} · {order.payment_status}</span></div>
        </div>
      </div>

      {/* Cancel / Reorder buttons */}
      <div className="mt-4 space-y-3">
        {canCancel && (
          <button
            onClick={() => setShowCancel(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-red-300 py-3 text-sm font-semibold text-red-600 hover:bg-red-50 transition"
          >
            <X className="h-4 w-4" /> Cancel Order
          </button>
        )}
        {!isTerminalOrder && (
          <button
            onClick={reorder}
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-green-600 py-3 text-sm font-semibold text-green-700 hover:bg-green-50"
          >
            <RefreshCw className="h-4 w-4" /> Reorder
          </button>
        )}
        {order.id !== 'guest' && (
          <Link
            to={`/help?order=${encodeURIComponent(order.id)}`}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-3 text-sm font-semibold text-gray-700 transition hover:border-green-200 hover:bg-green-50"
          >
            <MessageCircle className="h-4 w-4 text-green-700" /> Get help with this order
          </Link>
        )}
      </div>

      {/* Cancellation modal */}
      <AnimatePresence>
        {showCancel && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onClick={() => setShowCancel(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-lg font-bold text-gray-900">Cancel Order</h3>
              <p className="mt-1 text-sm text-gray-500">
                This action cannot be undone. Please tell us why you're cancelling.
              </p>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (required)"
                rows={3}
                className="mt-4 w-full rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-red-400"
              />
              <div className="mt-4 flex gap-3">
                <button
                  onClick={() => setShowCancel(false)}
                  className="flex-1 rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Keep Order
                </button>
                <button
                  onClick={cancelOrder}
                  disabled={!cancelReason.trim() || cancelling}
                  className="flex-1 rounded-xl bg-red-500 py-2.5 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-50"
                >
                  {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
