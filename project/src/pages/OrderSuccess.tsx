import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckCircle2, Package, MapPin, Truck, Banknote, MessageCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import type { Order, OrderItem } from '@/lib/types';

export default function OrderSuccess() {
  const [params] = useSearchParams();
  const orderNum = params.get('num') || '';
  const orderId = params.get('id') || '';
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const statusStep: Record<Order['status'], number> = {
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
  const currentStep = order ? statusStep[order.status] : 0;
  const terminalStatus = order?.status === 'Cancelled' || order?.status === 'Rejected';
  const isCashOnDelivery = order?.payment_method.toLowerCase() === 'cod'
    || order?.payment_method.toLowerCase() === 'cash on delivery';

  useEffect(() => {
    (async () => {
      if (orderId && orderId !== 'guest') {
        const { data: ord } = await supabase
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .maybeSingle();
        if (ord) {
          setOrder(ord as Order);
          const { data: its } = await supabase
            .from('order_items')
            .select('*')
            .eq('order_id', orderId);
          setItems(its || []);
        }
      }
      setLoading(false);
    })();
  }, [orderId]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <motion.div
        initial={{ scale: 0, rotate: -180 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 15 }}
        className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-100"
      >
        <CheckCircle2 className="h-12 w-12 text-green-600" />
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="mt-6 text-center"
      >
        <h1 className="text-2xl font-bold text-gray-900">Order Placed Successfully!</h1>
        <p className="mt-1 text-sm text-gray-500">Thank you for shopping with Cake n Gifts</p>
      </motion.div>

      {loading ? (
        <div className="mt-6 h-40 animate-pulse rounded-2xl bg-gray-100" />
      ) : order ? (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm"
        >
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Order Number</span>
              <span className="font-bold text-gray-900">#{order.order_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Payment Method</span>
              <span className="font-medium text-gray-800">{order.payment_method}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Order Status</span>
              <span className="font-medium text-green-700">{order.status}</span>
            </div>
            {order.address && (
              <div className="flex items-start justify-between border-t border-gray-100 pt-3">
                <span className="text-gray-500">Delivery Address</span>
                <span className="flex items-start gap-1 text-right text-gray-800">
                  <MapPin className="h-3.5 w-3.5 text-green-600 mt-0.5" />
                  <span>
                    {order.address.name}<br />
                    {order.address.address}, {order.address.city} - {order.address.pincode}
                  </span>
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-gray-100 pt-3 font-bold">
              <span className="text-gray-900">Order Total</span>
              <span className="text-gray-900">{formatPrice(order.total)}</span>
            </div>
          </div>
          {items.length > 0 && (
            <div className="mt-5 border-t border-gray-100 pt-4">
              <h2 className="mb-3 text-sm font-bold text-gray-900">Items in this order</h2>
              <ul className="space-y-2">
                {items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 text-gray-700">{item.name} <span className="text-gray-500">× {item.quantity}</span></span>
                    <span className="shrink-0 font-medium text-gray-900">{formatPrice(Number(item.price) * item.quantity)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <Banknote className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Payment status: {order.payment_status}. {isCashOnDelivery
                ? 'Cash on Delivery is collected when your order arrives.'
                : 'Delivery timing can vary; check the status below for progress.'}
            </p>
          </div>
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm"
        >
          <div className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Order Number</span>
              <span className="font-bold text-gray-900">#{orderNum}</span>
            </div>
            <p className="text-gray-600">The order record is not available yet. Check My Orders for the latest saved status, or contact the store with your order number.</p>
          </div>
        </motion.div>
      )}

      {/* Timeline */}
      <div className="mt-6 rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm">
        <h3 className="mb-4 font-bold text-gray-900">Order Status</h3>
        {terminalStatus && (
          <p className="mb-4 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
            This order is {order?.status?.toLowerCase()}. Contact the store if you need help.
          </p>
        )}
        {!terminalStatus && (
        <div className="space-y-4">
          {[
            { icon: CheckCircle2, label: 'Order received' },
            { icon: Package, label: 'Confirmed' },
            { icon: Package, label: 'Preparing' },
            { icon: Package, label: 'Ready for Delivery' },
            { icon: Truck, label: 'Out for Delivery' },
            { icon: MapPin, label: 'Delivered' },
          ].map((s, i) => {
            const done = order ? currentStep >= i : i === 0;
            const current = order ? currentStep === i : i === 0;
            return (
            <div key={s.label} className="flex items-center gap-3">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-full ${
                  done ? 'bg-green-100' : 'bg-gray-100'
                }`}
              >
                <s.icon className={`h-5 w-5 ${done ? 'text-green-600' : 'text-gray-400'}`} />
              </div>
              <span className={`text-sm font-medium ${done ? 'text-gray-900' : 'text-gray-400'}`}>
                {s.label}{current && order ? ` · ${order.status}` : ''}
              </span>
              {i < 5 && <div className="ml-9 h-4 w-0.5 bg-gray-200" />}
            </div>
            );
          })}
        </div>
        )}
        <p className="mt-4 text-xs text-gray-500">Status updates appear as the store processes the order; this is not live GPS tracking. See the <Link to="/delivery-policy" className="font-semibold text-green-700 underline">delivery details</Link>.</p>
      </div>

      <div className="mt-6 flex gap-3">
        <Link
          to={`/orders/${orderId}`}
          className="flex-1 rounded-xl bg-brand-green py-3 text-center text-sm font-semibold text-white hover:bg-orange-800"
        >
          Track Order
        </Link>
        <Link
          to="/products"
          className="flex-1 rounded-xl border-2 border-gray-200 py-3 text-center text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          Continue Shopping
        </Link>
      </div>
      <Link
        to={orderId && orderId !== 'guest' ? `/help?order=${encodeURIComponent(orderId)}` : '/help'}
        className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white py-3 text-sm font-semibold text-gray-700 shadow-sm transition hover:border-green-200 hover:bg-green-50"
      >
        <MessageCircle className="h-4 w-4 text-green-700" />
        Need help with this order?
      </Link>
    </div>
  );
}
