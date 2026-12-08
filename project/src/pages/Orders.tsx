import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Clock, ChevronRight, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import type { Order, OrderItem } from '@/lib/types';
import { formatPrice } from '@/lib/utils';
import { useCatalog } from '@/lib/commerce';

export default function Orders() {
  const { userId, addToCart, cart, setCartOpen, showToast } = useStore();
  const { products, loading: catalogLoading, error: catalogError } = useCatalog();
  const repeat = (orderId: string) => {
    let added = 0, skipped = 0;
    for (const line of items[orderId] || []) {
      const product = products.find(p=>p.id === line.product_id);
      if (!product) { skipped++; continue; }
      const existing = cart.find(c=>c.product.id===product.id)?.quantity || 0;
      const qty = Math.min(line.quantity, Math.max(0,product.stock-existing));
      if (qty>0) { addToCart(product,qty); added++; }
      if(qty<line.quantity) skipped++;
    }
    if(added) setCartOpen(true);
    if(skipped || !added) showToast(skipped?'Some items or quantities are no longer available. Review your basket.':'No items available to reorder.', 'error');
  };
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<Record<string, OrderItem[]>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (!userId) {
        setLoading(false);
        return;
      }
      const { data: ords } = await supabase
        .from('orders')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      setOrders(ords || []);
      if (ords && ords.length > 0) {
        const allItems: Record<string, OrderItem[]> = {};
        for (const o of ords) {
          const { data: its } = await supabase
            .from('order_items')
            .select('*')
            .eq('order_id', o.id);
          allItems[o.id] = its || [];
        }
        setItems(allItems);
      }
      setLoading(false);
    })();
  }, [userId]);

  const statusColors: Record<string, string> = {
    Pending: 'bg-brand-orange/20 text-brand-accent',
    Confirmed: 'bg-brand-green-50 text-brand-green',
    Preparing: 'bg-brand-green-50 text-brand-green',
    Packed: 'bg-brand-green-50 text-brand-green',
    Assigned: 'bg-brand-orange/20 text-brand-accent',
    'Out for Delivery': 'bg-brand-orange/20 text-brand-accent',
    Delivered: 'bg-brand-green-50 text-brand-green',
    Cancelled: 'bg-gray-100 text-brand-charcoal',
  };

  return (
    <div className="ds-page mx-auto max-w-4xl px-4 py-7">
      <p className="ds-eyebrow mb-2">Your order history</p>
      <h1 className="ds-page-heading mb-6">My Orders</h1>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-gray-100" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
          <Package className="h-12 w-12 text-gray-300" />
          <h3 className="mt-4 font-semibold text-gray-800">No orders yet</h3>
          <p className="mt-1 text-sm text-gray-500">Your order history will appear here</p>
          <Link to="/products" className="mt-4 rounded-xl bg-brand-green px-5 py-2 text-sm font-semibold text-white hover:bg-orange-800">
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <article key={order.id} className="rounded-2xl surface surface-hover"><Link
              to={`/orders/${order.id}`}
              className="block p-5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="h-5 w-5 text-green-600" />
                  <span className="font-bold text-gray-900">#{order.order_number}</span>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColors[order.status] || 'bg-gray-100'}`}>
                  {order.status}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-sm text-gray-500">
                <Clock className="h-3.5 w-3.5" />
                {new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                <span>·</span>
                <span>{items[order.id]?.length || 0} items</span>
              </div>
              {items[order.id] && items[order.id].length > 0 && (
                <div className="mt-3 flex gap-2">
                  {items[order.id].slice(0, 4).map((it) => (
                    <img key={it.id} src={it.image || ''} alt="" className="h-12 w-12 rounded-lg object-cover" />
                  ))}
                </div>
              )}
              <div className="mt-3 flex items-center justify-between">
                <span className="text-lg font-bold text-gray-900">{formatPrice(order.total)}</span>
                <span className="flex items-center gap-1 text-sm font-semibold text-green-600">
                  View Order <ChevronRight className="h-4 w-4" />
                </span>
              </div>
            </Link>{order.status === 'Delivered' && <div className="border-t border-gray-100 p-4 flex items-center justify-between gap-3"><span className="text-xs text-gray-500">Current menu prices apply</span><button type="button" disabled={catalogLoading || Boolean(catalogError) || !items[order.id]?.length} onClick={()=>repeat(order.id)} className="btn-outline-cta rounded-lg px-4 py-2 text-sm font-bold disabled:opacity-40"><RefreshCw className="inline h-4 w-4 mr-1"/> Order again</button></div>}</article>
          ))}
        </div>
      )}
    </div>
  );
}
