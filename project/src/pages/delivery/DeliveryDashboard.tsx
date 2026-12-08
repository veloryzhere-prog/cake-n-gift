import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { useStore } from '@/store/StoreContext';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Loader2, Package, Truck, X } from 'lucide-react';

type DeliveryOrder = {
  id: string; order_number: string; total: number; payment_status: string; status: string;
  address: { name?: string; address?: string; city?: string; pincode?: string; delivery_instructions?: string } | null;
  estimated_delivery_at?: string | null; courier?: string | null; tracking_number?: string | null;
};

export default function DeliveryDashboard() {
  const { showToast } = useStore();
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [proofOrder, setProofOrder] = useState<DeliveryOrder | null>(null);
  const [proofForm, setProofForm] = useState({ verification_method: 'recipient_confirmation', recipient_name: '', note: '' });
  const [exceptionOrder, setExceptionOrder] = useState<DeliveryOrder | null>(null);
  const [exceptionForm, setExceptionForm] = useState({ exception_code: 'customer_unavailable', description: '' });

  const loadOrders = useCallback(async () => {
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) { setOrders([]); setLoading(false); return; }
    const result = await supabase.functions.invoke('get-delivery-orders', { headers: { Authorization: `Bearer ${token}` } });
    if (result.error || !result.data?.success) {
      showToast(result.data?.error || 'Could not load assigned deliveries.', 'error');
      setOrders([]);
    } else setOrders(result.data.orders || []);
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    void loadOrders();
    const channel = supabase.channel('delivery-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => void loadOrders())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [loadOrders]);

  const startDelivery = async (id: string) => {
    setUpdating(id);
    const { data: session } = await supabase.auth.getSession();
    const token = session.session?.access_token;
    if (!token) { showToast('Your session has expired. Please log in again.', 'error'); setUpdating(null); return; }
    const { data, error } = await supabase.functions.invoke('update-order-status', { headers: { Authorization: `Bearer ${token}` }, body: { order_id: id, status: 'Out for Delivery' } });
    if (error || !data?.success) showToast(data?.error || 'Could not start this delivery.', 'error');
    else { showToast('Delivery started. The customer has been notified.'); await loadOrders(); }
    setUpdating(null);
  };

  const recordProof = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!proofOrder || updating) return;
    setUpdating(proofOrder.id);
    const { data, error } = await supabase.rpc('delivery_record_proof_of_delivery', {
      p_order_id: proofOrder.id,
      p_verification_method: proofForm.verification_method,
      p_recipient_name: proofForm.recipient_name.trim() || null,
      p_note: proofForm.note.trim() || null,
      p_storage_object_path: null,
    });
    setUpdating(null);
    if (error || !data) { showToast(error?.message || 'Delivery proof could not be recorded.', 'error'); return; }
    showToast('Delivery completed and proof recorded.');
    setProofOrder(null);
    setProofForm({ verification_method: 'recipient_confirmation', recipient_name: '', note: '' });
    await loadOrders();
  };

  const reportException = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!exceptionOrder || updating) return;
    if (exceptionForm.description.trim().length < 5) { showToast('Please describe the delivery issue.', 'error'); return; }
    setUpdating(exceptionOrder.id);
    const { data, error } = await supabase.rpc('delivery_report_exception', {
      p_order_id: exceptionOrder.id,
      p_exception_code: exceptionForm.exception_code,
      p_description: exceptionForm.description.trim(),
    });
    setUpdating(null);
    if (error || !data) { showToast(error?.message || 'Delivery issue could not be reported.', 'error'); return; }
    showToast('Delivery issue reported to the fulfilment team.');
    setExceptionOrder(null);
    setExceptionForm({ exception_code: 'customer_unavailable', description: '' });
  };

  const ready = orders.filter((order) => order.status === 'Ready for Delivery').length;
  const active = orders.filter((order) => order.status === 'Out for Delivery').length;

  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Field operations</p><h1 className="text-2xl font-bold text-gray-900">Delivery Dashboard</h1><p className="mt-1 text-sm text-gray-500">Your assigned route, customer handoff and delivery issue reporting.</p></div><button type="button" onClick={() => void loadOrders()} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-600">Refresh</button></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {[{ label: 'Assigned Orders', value: orders.length, icon: Package, color: 'bg-blue-50 text-blue-600' }, { label: 'Ready to Deliver', value: ready, icon: Truck, color: 'bg-orange-50 text-orange-600' }, { label: 'Out for Delivery', value: active, icon: CheckCircle2, color: 'bg-green-50 text-green-600' }].map((card, index) => <motion.div key={card.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100"><div className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.color}`}><card.icon className="h-5 w-5" /></div><div className="mt-3 text-2xl font-bold text-gray-900">{card.value}</div><div className="text-xs text-gray-500">{card.label}</div></motion.div>)}
      </div>
      <div className="mt-6"><h2 className="mb-4 font-bold text-gray-900">My Assigned Deliveries</h2>{loading ? <div className="space-y-3">{[1,2,3].map((index) => <div key={index} className="h-20 animate-pulse rounded-xl bg-gray-100" />)}</div> : orders.length === 0 ? <div className="rounded-2xl bg-white py-16 text-center shadow-sm ring-1 ring-gray-100"><Truck className="mx-auto h-12 w-12 text-gray-300" /><p className="mt-4 text-sm text-gray-400">No deliveries have been assigned to you.</p></div> : <div className="space-y-3">{orders.map((order) => <div key={order.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-100"><div className="flex items-start justify-between gap-3"><div><div className="font-bold text-gray-900">#{order.order_number}</div><div className="text-sm text-gray-500">{formatPrice(Number(order.total))} · {order.payment_status}</div>{order.address && <div className="mt-1 text-xs text-gray-500">{order.address.name} · {order.address.address}, {order.address.city} – {order.address.pincode}</div>}{order.address?.delivery_instructions && <div className="mt-2 rounded-lg bg-blue-50 p-2 text-xs text-blue-800">Delivery note: {order.address.delivery_instructions}</div>}{order.estimated_delivery_at && <div className="mt-1 text-xs text-blue-700">ETA: {new Date(order.estimated_delivery_at).toLocaleString('en-IN')}</div>}{order.tracking_number && <div className="mt-1 text-xs text-gray-500">Tracking: {order.tracking_number}</div>}</div><span className="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-700">{order.status}</span></div><div className="mt-3 flex flex-wrap gap-2">{updating === order.id ? <div className="flex w-full items-center justify-center gap-2 rounded-lg bg-gray-100 py-2 text-xs text-gray-500"><Loader2 className="h-4 w-4 animate-spin" />Updating…</div> : <>{order.status === 'Ready for Delivery' && <button onClick={() => void startDelivery(order.id)} className="flex-1 rounded-lg bg-orange-500 py-2.5 text-xs font-semibold text-white hover:bg-orange-600">Start delivery</button>}{order.status === 'Out for Delivery' && <button onClick={() => setProofOrder(order)} className="flex-1 rounded-lg bg-green-600 py-2.5 text-xs font-semibold text-white hover:bg-green-700">Complete with proof</button>}{['Ready for Delivery','Out for Delivery'].includes(order.status) && <button onClick={() => setExceptionOrder(order)} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />Report issue</button>}</>}</div></div>)}</div>}</div>

      {proofOrder && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><form onSubmit={recordProof} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Final handoff</p><h2 className="text-lg font-bold text-gray-900">Order #{proofOrder.order_number}</h2></div><button type="button" onClick={() => setProofOrder(null)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button></div><label className="block text-xs font-semibold text-gray-600">Verification method<select value={proofForm.verification_method} onChange={(event) => setProofForm((current) => ({ ...current, verification_method: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal"><option value="recipient_confirmation">Recipient confirmation</option><option value="signature">Signature collected</option><option value="photo">Delivery photo recorded</option><option value="otp_verified">OTP verified externally</option><option value="other">Other confirmation</option></select></label><label className="mt-3 block text-xs font-semibold text-gray-600">Recipient name (optional)<input value={proofForm.recipient_name} onChange={(event) => setProofForm((current) => ({ ...current, recipient_name: event.target.value }))} maxLength={120} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="mt-3 block text-xs font-semibold text-gray-600">Handoff note (optional)<textarea rows={3} value={proofForm.note} onChange={(event) => setProofForm((current) => ({ ...current, note: event.target.value }))} maxLength={1000} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><p className="mt-3 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">Only record this after handing the order to the recipient. No OTP value is stored.</p><div className="mt-4 flex gap-2"><button type="button" onClick={() => setProofOrder(null)} className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Cancel</button><button disabled={updating === proofOrder.id} className="flex-1 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{updating === proofOrder.id ? 'Saving…' : 'Confirm delivered'}</button></div></form></div>}

      {exceptionOrder && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"><form onSubmit={reportException} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Delivery exception</p><h2 className="text-lg font-bold text-gray-900">Order #{exceptionOrder.order_number}</h2></div><button type="button" onClick={() => setExceptionOrder(null)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button></div><label className="block text-xs font-semibold text-gray-600">Issue type<select value={exceptionForm.exception_code} onChange={(event) => setExceptionForm((current) => ({ ...current, exception_code: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal"><option value="customer_unavailable">Customer unavailable</option><option value="address_issue">Address issue</option><option value="weather_delay">Weather delay</option><option value="vehicle_issue">Vehicle issue</option><option value="damaged_package">Package damaged</option><option value="lost_package">Package missing</option><option value="carrier_delay">Carrier delay</option><option value="other">Other</option></select></label><label className="mt-3 block text-xs font-semibold text-gray-600">Details<textarea required minLength={5} maxLength={1000} rows={4} value={exceptionForm.description} onChange={(event) => setExceptionForm((current) => ({ ...current, description: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" placeholder="Describe what happened and any next step attempted." /></label><div className="mt-4 flex gap-2"><button type="button" onClick={() => setExceptionOrder(null)} className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Cancel</button><button disabled={updating === exceptionOrder.id} className="flex-1 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{updating === exceptionOrder.id ? 'Reporting…' : 'Report issue'}</button></div></form></div>}
    </div>
  );
}
