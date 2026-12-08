import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { useStore } from '@/store/StoreContext';
import { Search, X, Truck, Package, MapPin, CreditCard, Clock, Loader2, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Order, OrderItem } from '@/lib/types';
import SavedViewsBar from '@/components/admin/SavedViewsBar';

const ORDERS_PAGE_SIZE = 25;
const STATUSES = ['Pending', 'Confirmed', 'Preparing', 'Ready for Delivery', 'Out for Delivery', 'Delivered', 'Cancelled', 'Rejected'];

const VALID_NEXT_STATUSES: Record<string, string[]> = {
  'Pending': ['Confirmed', 'Rejected'],
  'Confirmed': ['Preparing', 'Cancelled'],
  'Preparing': ['Ready for Delivery', 'Cancelled'],
  'Ready for Delivery': ['Out for Delivery', 'Cancelled'],
  'Out for Delivery': ['Delivered'],
  'Delivered': [],
  'Cancelled': [],
  'Rejected': [],
};

type ReservationRecord = {
  id: string;
  product_id: string;
  warehouse_id: string;
  quantity: number;
  status: 'held' | 'committed' | 'released' | 'expired' | 'returned';
  expires_at: string | null;
  committed_at: string | null;
  released_at: string | null;
};

type PaymentRecord = {
  id: string;
  method: string;
  status: string;
  amount: number;
  provider_reference: string | null;
  created_at: string;
};

export default function AdminOrders() {
  const [searchParams] = useSearchParams();
  const { showToast, hasPermission, userId } = useStore();
  const canManageFulfilment = hasPermission('fulfilment.manage');
  const canUpdateOrders = hasPermission('orders.update');
  const canCancelOrders = hasPermission('orders.cancel');
  const [orders, setOrders] = useState<Order[]>([]);
  const [kitchenView,setKitchenView] = useState(() => searchParams.get('view') === 'kitchen');
  const [clock,setClock] = useState(Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),30000); return ()=>window.clearInterval(timer);},[]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState(() => searchParams.get('status') || '');
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [showTracking, setShowTracking] = useState(false);
  const [tracking, setTracking] = useState({ courier: '', tracking_number: '', tracking_url: '' });
  const [updating, setUpdating] = useState(false);
  const [deliveryStaff, setDeliveryStaff] = useState<{ id: string; full_name: string }[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [reservations, setReservations] = useState<ReservationRecord[]>([]);
  const [reservationError, setReservationError] = useState('');
  const [warehouseNames, setWarehouseNames] = useState<Record<string, string>>({});
  const orderDetailsRequest = useRef(0);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [recordingPayment, setRecordingPayment] = useState(false);

  useEffect(() => {
    const query = searchParams.get('q') || '';
    const status = searchParams.get('status') || '';
    setSearch(query);
    setFilter(status);
    setCurrentPage(1);
  }, [searchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const orderRequest = supabase.from('orders').select('*').order('created_at', { ascending: false });
      const staffRequest = canManageFulfilment
        ? supabase.rpc('admin_list_delivery_staff')
        : Promise.resolve({ data: [], error: null });
      const [{ data, error }, { data: staff, error: staffError }] = await Promise.all([orderRequest, staffRequest]);
      if (error) {
        console.error('Could not load admin orders', error);
        setLoadError('Orders could not be loaded. Check the admin data connection and try again.');
        return;
      }
      if (staffError) {
        console.error('Could not load delivery staff', staffError);
        showToast('Delivery staff could not be loaded.', 'error');
      } else {
        setDeliveryStaff(staff || []);
      }
      setOrders(data || []);
      setLoadError('');
    } catch (cause) {
      console.error('Could not load admin orders', cause);
      setLoadError('Orders could not be loaded. Check the admin data connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [canManageFulfilment, canUpdateOrders, canCancelOrders, showToast]);

  useEffect(() => {
    void load();
    const channel = supabase.channel('admin-orders').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => void load()).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  const closeOrder = () => {
    orderDetailsRequest.current += 1;
    setSelectedOrder(null);
  };


  const openOrder = async (order: Order) => {
    const requestId = ++orderDetailsRequest.current;
    setSelectedOrder(order);
    setShowTracking(false);
    setTracking({ courier: '', tracking_number: '', tracking_url: '' });
    setPaymentMethod('Cash');
    setPaymentAmount(String(order.total));
    setPaymentReference('');
    setReservationError('');
    setReservations([]);
    setWarehouseNames({});
    const [itemsResult, paymentsResult, reservationsResult, warehousesResult] = await Promise.all([
      supabase.from('order_items').select('*').eq('order_id', order.id),
      supabase.from('payment_transactions').select('id, method, status, amount, provider_reference, created_at').eq('order_id', order.id).order('created_at', { ascending: false }),
      supabase.from('order_stock_reservations').select('id, product_id, warehouse_id, quantity, status, expires_at, committed_at, released_at').eq('order_id', order.id).order('created_at', { ascending: true }),
      supabase.from('warehouses').select('id, name'),
    ]);
    if (requestId !== orderDetailsRequest.current) return;
    if (itemsResult.error) showToast(itemsResult.error.message, 'error');
    if (paymentsResult.error) showToast(paymentsResult.error.message, 'error');
    if (warehousesResult.error) showToast('Warehouse names could not be loaded.', 'error');
    setOrderItems(itemsResult.data || []);
    setPayments((paymentsResult.data || []) as PaymentRecord[]);
    setWarehouseNames(Object.fromEntries((warehousesResult.data || []).map((warehouse) => [warehouse.id, warehouse.name])));
    if (reservationsResult.error) {
      setReservations([]);
      setReservationError(reservationsResult.error.code === 'PGRST205' || /does not exist|schema cache/i.test(reservationsResult.error.message)
        ? 'Reservation tracking is not available in this database yet. Apply the reservation lifecycle migration after staging verification.'
        : 'Reservation records could not be loaded. Check the admin database permissions.');
    } else {
      setReservations((reservationsResult.data || []) as ReservationRecord[]);
      setReservationError('');
    }
    const collected = (paymentsResult.data || [])
      .filter((payment) => payment.status === 'succeeded' && payment.method !== 'Refund')
      .reduce((sum, payment) => sum + Number(payment.amount), 0);
    setPaymentAmount(String(Math.max(0, Number(order.total) - collected)));
  };

  const recordPayment = async () => {
    if (!selectedOrder || recordingPayment) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Enter a payment amount greater than zero.', 'error');
      return;
    }
    setRecordingPayment(true);
    const { data, error } = await supabase.rpc('record_order_payment', {
      p_order_id: selectedOrder.id,
      p_method: paymentMethod,
      p_amount: amount,
      p_reference: paymentReference || null,
      p_notes: null,
    });
    setRecordingPayment(false);
    if (error || !data) {
      showToast(error?.message || 'Payment could not be recorded.', 'error');
      return;
    }
    const [{ data: paymentRows, error: paymentError }, { data: refreshedOrder, error: orderError }] = await Promise.all([
      supabase.from('payment_transactions').select('id, method, status, amount, provider_reference, created_at').eq('order_id', selectedOrder.id).order('created_at', { ascending: false }),
      supabase.from('orders').select('*').eq('id', selectedOrder.id).single(),
    ]);
    if (paymentError) showToast(paymentError.message, 'error');
    if (orderError) showToast(orderError.message, 'error');
    if (paymentRows) setPayments(paymentRows as PaymentRecord[]);
    if (refreshedOrder) {
      setSelectedOrder(refreshedOrder);
      setOrders((current) => current.map((order) => order.id === refreshedOrder.id ? refreshedOrder : order));
    }
    setPaymentReference('');
    showToast(`Payment recorded. Order is ${data.payment_status}.`);
  };

  const updateStatus = async (id: string, status: string, trackingInfo?: { courier?: string; tracking_number?: string; tracking_url?: string }) => {
    const detailRequestAtStart = orderDetailsRequest.current;
    setUpdating(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) {
        showToast('Authentication error', 'error');
        return;
      }

      const { data: result, error } = await supabase.functions.invoke('update-order-status', {
        headers: { Authorization: `Bearer ${token}` },
        body: {
          order_id: id,
          status,
          courier: trackingInfo?.courier,
          tracking_number: trackingInfo?.tracking_number,
          tracking_url: trackingInfo?.tracking_url,
        },
      });
      if (error || !result?.success) throw new Error(result?.error || 'Failed to update status');

      setOrders((prev) => prev.map((o) => (o.id === id ? result.order : o)));
      if (selectedOrder?.id === id && detailRequestAtStart === orderDetailsRequest.current) {
        setSelectedOrder(result.order);
        const { data: reservationRows, error: reservationLoadError } = await supabase
          .from('order_stock_reservations')
          .select('id, product_id, warehouse_id, quantity, status, expires_at, committed_at, released_at')
          .eq('order_id', id)
          .order('created_at', { ascending: true });
        if (reservationLoadError) {
          setReservationError('Reservation state could not be refreshed. Reopen this order to retry.');
        } else {
          setReservationError('');
          setReservations((reservationRows || []) as ReservationRecord[]);
        }
      }
      showToast(`Order marked as ${status}`);
      setShowTracking(false);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update order status', 'error');
    } finally {
      setUpdating(false);
    }
  };

  const assignDelivery = async (delivery_boy_id: string) => {
    if (!canManageFulfilment || !selectedOrder || assigning) return;
    setAssigning(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) throw new Error('Your session has expired. Please sign in again.');
      const { data, error } = await supabase.functions.invoke('assign-order', { headers: { Authorization: `Bearer ${token}` }, body: { order_id: selectedOrder.id, delivery_boy_id } });
      if (error || !data?.success) throw new Error(data?.error || 'Could not assign delivery partner.');
      setSelectedOrder(data.order);
      setOrders((current) => current.map((order) => order.id === data.order.id ? data.order : order));
      showToast('Delivery partner assigned.');
    } catch (caught: unknown) {
      showToast(caught instanceof Error ? caught.message : 'Could not assign delivery partner.', 'error');
    } finally { setAssigning(false); }
  };

  // Retained for existing tracking metadata fields. Dispatch itself is governed
  // by the lifecycle controls above and requires an assigned delivery partner.
  const handleShipWithTracking = () => {
    if (selectedOrder) void updateStatus(selectedOrder.id, 'Out for Delivery', tracking);
  };

  const filtered = orders.filter((o) => {
    if (filter && o.status !== filter) return false;
    if (search && !o.order_number.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / ORDERS_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageOrders = filtered.slice((safePage - 1) * ORDERS_PAGE_SIZE, safePage * ORDERS_PAGE_SIZE);

  const statusColors: Record<string, string> = {
    Pending: 'bg-yellow-100 text-yellow-700',
    Confirmed: 'bg-blue-100 text-blue-700',
    Preparing: 'bg-blue-100 text-blue-700',
    'Ready for Delivery': 'bg-indigo-100 text-indigo-700',
    'Out for Delivery': 'bg-orange-100 text-orange-700',
    Delivered: 'bg-green-100 text-green-700',
    Cancelled: 'bg-red-100 text-red-700',
    Rejected: 'bg-red-100 text-red-700',
  };

  return (
    <div>
      <div className="admin-page-heading-row"><div><p className="ds-eyebrow">Commerce operations</p><h1 className="admin-page-title">Kitchen & orders</h1><p className="admin-page-description">Review orders, track payment status and move fulfilment forward.</p></div><span className="admin-page-meta">{orders.length.toLocaleString('en-IN')} loaded</span></div>

      <div className="cng-kitchen-toolbar"><button aria-pressed={!kitchenView} onClick={()=>setKitchenView(false)}>Order list</button><button aria-pressed={kitchenView} onClick={()=>setKitchenView(true)}>Kitchen board</button><button onClick={()=>void load()}>Refresh orders</button></div>
      {kitchenView && !loading && !loadError && <section aria-label="Kitchen board" className="cng-kitchen-board">{['Pending','Confirmed','Preparing','Ready for Delivery'].map(stage=>{const queue=orders.filter(o=>o.status===stage).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));return <div key={stage} className="cng-kitchen-lane"><h2>{stage}<span>{queue.length}</span></h2>{queue.length===0 && <p className="text-xs text-gray-500 p-3">No orders in this stage</p>}{queue.map(o=><button key={o.id} onClick={()=>void openOrder(o)} className="cng-kitchen-ticket"><strong>#{o.order_number}</strong><span>{Math.max(0,Math.floor((clock-Date.parse(o.created_at))/60000))} min since placed</span><span>{formatPrice(o.total)} · {o.payment_status}</span><small>Open order & actions →</small></button>)}</div>})}</section>}
      <SavedViewsBar scope="orders" userId={userId} currentValue={{ filter, search }} onApply={(view) => { setFilter(view.filter || ''); setSearch(view.search || ''); setCurrentPage(1); }} />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input
            placeholder="Search by order number..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
            className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-green-500"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => { setFilter(e.target.value); setCurrentPage(1); }}
          className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm outline-none focus:border-green-500"
        >
          <option value="">All Status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-gray-100" />)}
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">
          <p>{loadError}</p>
          <button onClick={() => void load()} className="mt-3 font-semibold underline">Try again</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
          <p className="text-sm text-gray-400">No orders found</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-semibold text-gray-500 uppercase">
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody>
              {pageOrders.map((o) => (
                <tr key={o.id} className="border-b border-gray-50 hover:bg-gray-50 cursor-pointer" onClick={() => openOrder(o)}>
                  <td className="px-4 py-3 font-semibold text-gray-900">#{o.order_number}</td>
                  <td className="px-4 py-3 font-medium text-gray-800">{formatPrice(o.total)}</td>
                  <td className="px-4 py-3 text-gray-600">{o.payment_method}</td>
                  <td className="px-4 py-3 text-gray-500">{new Date(o.created_at).toLocaleDateString('en-IN')}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors[o.status] || 'bg-gray-100'}`}>
                      {o.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button className="text-xs font-semibold text-green-600 hover:text-green-700">View →</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && !loadError && filtered.length > 0 && (
        <div className="admin-pagination" aria-label="Order table pagination">
          <span>Showing {(safePage - 1) * ORDERS_PAGE_SIZE + 1}–{Math.min(safePage * ORDERS_PAGE_SIZE, filtered.length)} of {filtered.length} orders</span>
          <div>
            <button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={safePage <= 1} aria-label="Previous orders page"><ChevronLeft size={16} /></button>
            <span>Page {safePage} of {totalPages}</span>
            <button type="button" onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))} disabled={safePage >= totalPages} aria-label="Next orders page"><ChevronRight size={16} /></button>
          </div>
        </div>
      )}

      {/* Order Detail Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex justify-end" onClick={closeOrder}>
          <div className="absolute inset-0 bg-black/40" />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            className="relative h-full w-full max-w-md overflow-y-auto bg-white shadow-xl"
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4">
              <h2 className="text-lg font-bold text-gray-900">Order #{selectedOrder.order_number}</h2>
              <button onClick={closeOrder} className="rounded-lg p-1.5 hover:bg-gray-100">
                <X className="h-5 w-5 text-gray-500" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Status */}
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-gray-700">Current Status</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColors[selectedOrder.status] || 'bg-gray-100'}`}>
                    {selectedOrder.status}
                  </span>
                </div>
                {!['Cancelled', 'Rejected', 'Delivered'].includes(selectedOrder.status) && (
                  <div className="mt-3">
                    <label className="text-xs font-medium text-gray-500">Update Status</label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(VALID_NEXT_STATUSES[selectedOrder.status] || []).filter((nextStatus) => nextStatus === 'Cancelled' || nextStatus === 'Rejected' ? canCancelOrders : canUpdateOrders).map((s) => (
                        <button
                          key={s}
                          onClick={() => {
                            updateStatus(selectedOrder.id, s);
                          }}
                          disabled={updating}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                            s === 'Cancelled'
                              ? 'bg-red-50 text-red-600 hover:bg-red-100'
                              : 'bg-green-50 text-green-700 hover:bg-green-100'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {canManageFulfilment && ['Confirmed', 'Preparing', 'Ready for Delivery'].includes(selectedOrder.status) && (
                <div className="rounded-xl bg-orange-50 p-4">
                  <label className="block text-sm font-semibold text-orange-900">Assign delivery partner</label>
                  <p className="mt-1 text-xs text-orange-700">Assignment does not dispatch the order; the delivery partner can start only when it is ready.</p>
                  <select value={selectedOrder.delivery_boy_id || ''} disabled={assigning} onChange={(event) => event.target.value && void assignDelivery(event.target.value)} className="mt-3 w-full rounded-lg border border-orange-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500">
                    <option value="">Select an active delivery partner</option>
                    {deliveryStaff.map((staff) => <option key={staff.id} value={staff.id}>{staff.full_name}</option>)}
                  </select>
                </div>
              )}

              {/* Tracking info form (when shipping) */}
              {showTracking && (
                <div className="rounded-xl bg-blue-50 p-4">
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-blue-800">
                    <Truck className="h-4 w-4" /> Shipping Information
                  </h3>
                  <div className="space-y-2">
                    <input
                      placeholder="Courier name (e.g. DTDC, Delhivery)"
                      value={tracking.courier}
                      onChange={(e) => setTracking({ ...tracking, courier: e.target.value })}
                      className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                    <input
                      placeholder="Tracking number"
                      value={tracking.tracking_number}
                      onChange={(e) => setTracking({ ...tracking, tracking_number: e.target.value })}
                      className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                    <input
                      placeholder="Tracking URL (optional)"
                      value={tracking.tracking_url}
                      onChange={(e) => setTracking({ ...tracking, tracking_url: e.target.value })}
                      className="w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => setShowTracking(false)}
                        className="flex-1 rounded-lg border border-gray-200 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleShipWithTracking}
                        disabled={updating}
                        className="flex-1 rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {updating ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Ship Order'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Existing tracking info */}
              {selectedOrder.courier && (
                <div className="rounded-xl bg-gray-50 p-4">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-gray-700">
                    <Truck className="h-4 w-4" /> Shipping Info
                  </h3>
                  <div className="space-y-1 text-xs text-gray-600">
                    <div>Courier: {selectedOrder.courier}</div>
                    {selectedOrder.tracking_number && <div>Tracking: {selectedOrder.tracking_number}</div>}
                    {selectedOrder.tracking_url && (
                      <a href={selectedOrder.tracking_url} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
                        Track shipment →
                      </a>
                    )}
                    {selectedOrder.shipped_at && (
                      <div>Shipped: {new Date(selectedOrder.shipped_at).toLocaleString('en-IN')}</div>
                    )}
                  </div>
                </div>
              )}

              {/* Customer info */}
              {selectedOrder.address && (
                <div className="rounded-xl bg-gray-50 p-4">
                  <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-gray-700">
                    <MapPin className="h-4 w-4" /> Delivery Address
                  </h3>
                  <div className="text-sm text-gray-600">
                    <p className="font-medium text-gray-800">{selectedOrder.address.name}</p>
                    <p>{selectedOrder.address.address}</p>
                    <p>{selectedOrder.address.city}, {selectedOrder.address.state} - {selectedOrder.address.pincode}</p>
                    <p>{selectedOrder.address.phone}</p>
                  </div>
                </div>
              )}

              {/* Warehouse-level reservation and stock commitment */}
              <div className="rounded-xl border border-gray-100 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-gray-800">Inventory reservation</h3>
                  {reservations.length > 0 && (
                    <span className="rounded-full bg-gray-100 px-2 py-1 text-[10px] font-semibold text-gray-600">
                      {reservations.length} allocation{reservations.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
                {reservationError ? (
                  <p className="mt-2 text-xs leading-relaxed text-amber-700">{reservationError}</p>
                ) : reservations.length === 0 ? (
                  <p className="mt-2 text-xs leading-relaxed text-gray-500">
                    Legacy order: no warehouse reservation records exist. Its stock was handled by the pre-reservation inventory flow.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {reservations.map((reservation) => (
                      <div key={reservation.id} className="rounded-lg bg-gray-50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-gray-800">
                            {orderItems.find((item) => item.product_id === reservation.product_id)?.name || 'Product'}
                          </span>
                          <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${
                            reservation.status === 'held' ? 'bg-amber-100 text-amber-800' :
                            reservation.status === 'committed' ? 'bg-green-100 text-green-800' :
                            reservation.status === 'returned' ? 'bg-blue-100 text-blue-800' :
                            'bg-gray-200 text-gray-700'
                          }`}>{reservation.status}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-gray-500">
                          {warehouseNames[reservation.warehouse_id] || 'Warehouse'} · {reservation.quantity} unit{reservation.quantity === 1 ? '' : 's'}
                        </div>
                        {reservation.status === 'held' && reservation.expires_at && (
                          <div className="mt-1 text-[11px] text-amber-700">Hold expires: {new Date(reservation.expires_at).toLocaleString('en-IN')}</div>
                        )}
                        {reservation.committed_at && (
                          <div className="mt-1 text-[11px] text-gray-500">Committed: {new Date(reservation.committed_at).toLocaleString('en-IN')}</div>
                        )}
                        {reservation.released_at && (
                          <div className="mt-1 text-[11px] text-gray-500">Released/returned: {new Date(reservation.released_at).toLocaleString('en-IN')}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment info */}
              <div className="flex items-center justify-between rounded-xl bg-gray-50 p-4">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-gray-500" />
                  <span className="text-sm font-medium text-gray-700">{selectedOrder.payment_method}</span>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  selectedOrder.payment_status === 'Paid' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                }`}>
                  {selectedOrder.payment_status}
                </span>
              </div>

              <div className="rounded-xl border border-gray-100 p-4">
                <h3 className="text-sm font-bold text-gray-800">Payment ledger</h3>
                <p className="mt-1 text-xs text-gray-500">Record a payment only after it has actually been received or verified in-store. Gateway payments require a separately configured provider.</p>
                {payments.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {payments.map((payment) => (
                      <div key={payment.id} className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-gray-600">{payment.method} · {payment.status}{payment.provider_reference ? ` · ${payment.provider_reference}` : ''}</span>
                        <span className="font-semibold text-gray-800">{formatPrice(payment.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {selectedOrder.payment_status !== 'Paid' && selectedOrder.payment_status !== 'Refunded' && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_110px_1fr_auto]">
                    <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="rounded-lg border border-gray-200 bg-white px-2.5 py-2 text-sm">
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI (verified)</option>
                      <option value="Card">Card (verified)</option>
                    </select>
                    <input type="number" min="0.01" step="0.01" aria-label="Payment amount" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} className="rounded-lg border border-gray-200 px-2.5 py-2 text-sm" />
                    <input aria-label="Payment reference" placeholder="Transaction / receipt reference" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} className="rounded-lg border border-gray-200 px-2.5 py-2 text-sm" />
                    <button disabled={recordingPayment} onClick={() => void recordPayment()} className="rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{recordingPayment ? 'Saving…' : 'Record'}</button>
                  </div>
                )}
              </div>

              {/* Order items */}
              <div>
                <h3 className="mb-3 text-sm font-bold text-gray-700">Order Items</h3>
                <div className="space-y-2">
                  {orderItems.map((it) => (
                    <div key={it.id} className="flex items-center gap-3 rounded-lg bg-gray-50 p-3">
                      {it.image && <img src={it.image} alt="" className="h-10 w-10 rounded-lg object-cover" />}
                      <div className="flex-1">
                        <div className="text-sm font-medium text-gray-800">{it.name}</div>
                        <div className="text-xs text-gray-500">Qty {it.quantity} · {it.unit}</div>
                      </div>
                      <span className="text-sm font-medium">{formatPrice(it.price * it.quantity)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              <div className="space-y-1.5 border-t border-gray-100 pt-3 text-sm">
                <div className="flex justify-between text-gray-600"><span>Subtotal</span><span>{formatPrice(selectedOrder.subtotal)}</span></div>
                {selectedOrder.discount > 0 && <div className="flex justify-between text-green-600"><span>Discount</span><span>-{formatPrice(selectedOrder.discount)}</span></div>}
                <div className="flex justify-between text-gray-600"><span>Delivery Fee</span><span>{selectedOrder.delivery_fee === 0 ? 'FREE' : formatPrice(selectedOrder.delivery_fee)}</span></div>
                <div className="flex justify-between font-bold text-gray-900"><span>Total</span><span>{formatPrice(selectedOrder.total)}</span></div>
              </div>

              {/* Timestamps */}
              <div className="space-y-1 text-xs text-gray-400">
                <div className="flex items-center gap-1"><Clock className="h-3 w-3" /> Placed: {new Date(selectedOrder.created_at).toLocaleString('en-IN')}</div>
                {selectedOrder.cancelled_at && <div className="flex items-center gap-1"><X className="h-3 w-3" /> Cancelled: {new Date(selectedOrder.cancelled_at).toLocaleString('en-IN')}</div>}
                {selectedOrder.delivered_at && <div className="flex items-center gap-1"><Package className="h-3 w-3" /> Delivered: {new Date(selectedOrder.delivered_at).toLocaleString('en-IN')}</div>}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
