import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { useStore } from '@/store/StoreContext';
import { AlertTriangle, CheckCircle2, MapPin, Package, Plus, RefreshCw, Search, Truck, X } from 'lucide-react';

type DeliveryOrder = {
  id: string; order_number: string; total: number; status: string; payment_status: string;
  address: { name?: string; address?: string; city?: string; pincode?: string; delivery_instructions?: string } | null;
  delivery_boy_id: string | null; courier: string | null; tracking_number: string | null;
  tracking_url: string | null; estimated_delivery_at: string | null; assigned_at: string | null;
  shipped_at: string | null; delivered_at: string | null; created_at: string;
};
type Shipment = { id: string; order_id: string; status: string; carrier: string | null; tracking_number: string | null; tracking_url: string | null; estimated_delivery_at: string | null; updated_at: string };
type DeliveryStaff = { id: string; full_name: string };
type DeliveryZone = { id: string; zone_code: string; name: string; postal_codes: string[]; delivery_fee: number; minimum_order_value: number; free_delivery_threshold: number | null; estimated_min_days: number; estimated_max_days: number; is_active: boolean };
type DeliveryException = { id: string; order_id: string; exception_code: string; description: string; status: string; created_at: string; order?: { order_number?: string } };

const ACTIVE_STATUSES = ['Ready for Delivery', 'Out for Delivery', 'Shipped', 'Delivered'];
const money = (value: number | string | null | undefined) => formatPrice(Number(value || 0));

export default function AdminDelivery() {
  const { showToast, hasPermission } = useStore();
  const canManage = hasPermission('fulfilment.manage');
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [staff, setStaff] = useState<DeliveryStaff[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [exceptions, setExceptions] = useState<DeliveryException[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('active');
  const [schemaAvailable, setSchemaAvailable] = useState(true);
  const [shipmentOrder, setShipmentOrder] = useState<DeliveryOrder | null>(null);
  const [shipmentForm, setShipmentForm] = useState({ carrier: '', tracking_number: '', tracking_url: '', estimated_delivery: '' });
  const [showZoneForm, setShowZoneForm] = useState(false);
  const [zoneForm, setZoneForm] = useState({ zone_code: '', name: '', postal_codes: '', delivery_fee: '0', minimum_order_value: '0', free_delivery_threshold: '', estimated_min_days: '1', estimated_max_days: '3' });

  const load = useCallback(async () => {
    setLoading(true);
    const [ordersResult, staffResult, shipmentResult, zoneResult, exceptionResult] = await Promise.all([
      supabase.from('orders').select('id,order_number,total,status,payment_status,address,delivery_boy_id,courier,tracking_number,tracking_url,estimated_delivery_at,assigned_at,shipped_at,delivered_at,created_at').in('status', ACTIVE_STATUSES).order('created_at', { ascending: false }).limit(200),
      supabase.rpc('admin_list_delivery_staff'),
      supabase.from('delivery_shipments').select('id,order_id,status,carrier,tracking_number,tracking_url,estimated_delivery_at,updated_at').order('updated_at', { ascending: false }).limit(300),
      supabase.from('delivery_zones').select('id,zone_code,name,postal_codes,delivery_fee,minimum_order_value,free_delivery_threshold,estimated_min_days,estimated_max_days,is_active').order('name'),
      supabase.from('delivery_exceptions').select('id,order_id,exception_code,description,status,created_at').in('status', ['open', 'investigating']).order('created_at', { ascending: false }).limit(50),
    ]);
    if (ordersResult.error) showToast('Delivery orders could not be loaded.', 'error');
    else setOrders((ordersResult.data || []) as DeliveryOrder[]);
    if (staffResult.error) showToast('Delivery partner list could not be loaded.', 'error');
    else setStaff((staffResult.data || []) as DeliveryStaff[]);
    const schemaMissing = [shipmentResult.error, zoneResult.error, exceptionResult.error].some((error) => error && (error.code === 'PGRST205' || /does not exist|schema cache/i.test(error.message)));
    setSchemaAvailable(!schemaMissing);
    if (!shipmentResult.error) setShipments((shipmentResult.data || []) as Shipment[]);
    if (!zoneResult.error) setZones((zoneResult.data || []) as DeliveryZone[]);
    if (!exceptionResult.error) setExceptions((exceptionResult.data || []) as DeliveryException[]);
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    void load();
    const channel = supabase.channel('part08-delivery-workspace')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_shipments' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_exceptions' }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [load]);

  const shipmentByOrder = useMemo(() => new Map(shipments.map((shipment) => [shipment.order_id, shipment])), [shipments]);
  const staffById = useMemo(() => new Map(staff.map((person) => [person.id, person.full_name])), [staff]);
  const visibleOrders = useMemo(() => orders.filter((order) => {
    if (filter === 'active' && order.status === 'Delivered') return false;
    if (filter === 'delivered' && order.status !== 'Delivered') return false;
    if (filter === 'all') return true;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return order.order_number.toLowerCase().includes(query)
      || (order.address?.pincode || '').toLowerCase().includes(query)
      || (order.courier || '').toLowerCase().includes(query)
      || (order.tracking_number || '').toLowerCase().includes(query);
  }), [orders, filter, search]);

  const openShipment = (order: DeliveryOrder) => {
    const shipment = shipmentByOrder.get(order.id);
    setShipmentOrder(order);
    setShipmentForm({
      carrier: shipment?.carrier || order.courier || '',
      tracking_number: shipment?.tracking_number || order.tracking_number || '',
      tracking_url: shipment?.tracking_url || order.tracking_url || '',
      estimated_delivery: (shipment?.estimated_delivery_at || order.estimated_delivery_at || '').slice(0, 16),
    });
  };

  const saveShipment = async (event: FormEvent) => {
    event.preventDefault();
    if (!shipmentOrder || saving) return;
    setSaving(true);
    const { data, error } = await supabase.rpc('delivery_create_shipment', {
      p_order_id: shipmentOrder.id,
      p_carrier: shipmentForm.carrier.trim() || null,
      p_tracking_number: shipmentForm.tracking_number.trim() || null,
      p_tracking_url: shipmentForm.tracking_url.trim() || null,
      p_estimated_delivery_at: shipmentForm.estimated_delivery ? new Date(shipmentForm.estimated_delivery).toISOString() : null,
      p_zone_id: null,
    });
    setSaving(false);
    if (error || !data) { showToast(error?.message || 'Shipment details could not be saved.', 'error'); return; }
    showToast('Shipment tracking details saved.');
    setShipmentOrder(null);
    await load();
  };

  const saveZone = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const postalCodes = [...new Set(zoneForm.postal_codes.split(/[\s,;]+/).map((value) => value.trim()).filter(Boolean))];
    if (!zoneForm.zone_code.trim() || !/^[A-Z0-9_-]{2,24}$/i.test(zoneForm.zone_code.trim()) || !zoneForm.name.trim() || !postalCodes.length || postalCodes.some((code) => !/^\d{5,10}$/.test(code))) {
      showToast('Enter a 2–24 character zone code, name and valid postal codes (5–10 digits).', 'error'); return;
    }
    if (Number(zoneForm.estimated_max_days) < Number(zoneForm.estimated_min_days)) {
      showToast('Maximum ETA days must be greater than or equal to minimum ETA days.', 'error'); return;
    }
    setSaving(true);
    const { error } = await supabase.from('delivery_zones').insert({
      zone_code: zoneForm.zone_code.trim().toUpperCase(), name: zoneForm.name.trim(), postal_codes: postalCodes,
      delivery_fee: Number(zoneForm.delivery_fee), minimum_order_value: Number(zoneForm.minimum_order_value),
      free_delivery_threshold: zoneForm.free_delivery_threshold ? Number(zoneForm.free_delivery_threshold) : null,
      estimated_min_days: Number(zoneForm.estimated_min_days), estimated_max_days: Number(zoneForm.estimated_max_days), created_by: (await supabase.auth.getUser()).data.user?.id || null,
    });
    setSaving(false);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Delivery zone created.');
    setShowZoneForm(false);
    setZoneForm({ zone_code: '', name: '', postal_codes: '', delivery_fee: '0', minimum_order_value: '0', free_delivery_threshold: '', estimated_min_days: '1', estimated_max_days: '3' });
    await load();
  };

  const toggleZone = async (zone: DeliveryZone) => {
    const { error } = await supabase.from('delivery_zones').update({ is_active: !zone.is_active, updated_at: new Date().toISOString() }).eq('id', zone.id);
    if (error) showToast(error.message, 'error');
    else { showToast(zone.is_active ? 'Delivery zone paused.' : 'Delivery zone activated.'); await load(); }
  };

  const resolveException = async (exceptionId: string) => {
    const { error } = await supabase.rpc('delivery_resolve_exception', { p_exception_id: exceptionId, p_status: 'resolved', p_resolution_note: 'Reviewed by fulfilment team.' });
    if (error) showToast(error.message, 'error');
    else { showToast('Delivery exception resolved.'); await load(); }
  };

  const activeCount = orders.filter((order) => order.status !== 'Delivered').length;
  const deliveredCount = orders.filter((order) => order.status === 'Delivered').length;
  const unassignedCount = orders.filter((order) => order.status !== 'Delivered' && !order.delivery_boy_id).length;
  const trackingCount = shipments.filter((shipment) => !['delivered', 'cancelled', 'return_to_sender'].includes(shipment.status)).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="ds-eyebrow">Commerce operations</p><h1 className="admin-page-title">Delivery & Logistics</h1><p className="admin-page-description">Dispatch visibility, carrier tracking, service zones and delivery exceptions.</p></div>
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"><RefreshCw className="h-4 w-4" /> Refresh</button>
      </div>

      {!schemaAvailable && <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><strong>Shipment database migration required.</strong> Legacy order delivery remains visible, but shipment history, delivery zones and exception records will appear after applying Part 08 migration 20261117190000.</div>}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: 'Active deliveries', value: activeCount, icon: Truck, tone: 'bg-blue-50 text-blue-700' },
          { label: 'Awaiting assignment', value: unassignedCount, icon: Package, tone: 'bg-amber-50 text-amber-700' },
          { label: 'Delivered (loaded)', value: deliveredCount, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
          { label: 'Tracked shipments', value: trackingCount, icon: MapPin, tone: 'bg-violet-50 text-violet-700' },
        ].map((card) => <div key={card.label} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"><div className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.tone}`}><card.icon className="h-5 w-5" /></div><div className="mt-3 text-2xl font-bold text-gray-900">{loading ? '—' : card.value}</div><div className="mt-0.5 text-xs text-gray-500">{card.label}</div></div>)}
      </div>

      <section className="rounded-2xl border border-gray-100 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4">
          <div><h2 className="font-bold text-gray-900">Delivery queue</h2><p className="mt-0.5 text-xs text-gray-500">Orders currently in dispatch or recently delivered.</p></div>
          <div className="flex flex-wrap gap-2">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Order, PIN or tracking" className="w-56 max-w-full rounded-xl border border-gray-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500" /></div>
            <select value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-xl border border-gray-200 px-3 py-2 text-sm"><option value="active">Active</option><option value="delivered">Delivered</option><option value="all">All loaded</option></select>
          </div>
        </div>
        {loading ? <div className="space-y-3 p-4">{[1,2,3].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-gray-100" />)}</div> : visibleOrders.length === 0 ? <div className="p-12 text-center"><Truck className="mx-auto h-10 w-10 text-gray-300" /><p className="mt-3 text-sm text-gray-500">No delivery orders match this view.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500"><tr><th className="px-4 py-3">Order</th><th className="px-4 py-3">Destination</th><th className="px-4 py-3">Partner</th><th className="px-4 py-3">Carrier / tracking</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">ETA</th><th className="px-4 py-3">Action</th></tr></thead><tbody>{visibleOrders.map((order) => { const shipment = shipmentByOrder.get(order.id); return <tr key={order.id} className="border-t border-gray-100 hover:bg-gray-50/70"><td className="px-4 py-3"><div className="font-semibold text-gray-900">#{order.order_number}</div><div className="text-xs text-gray-500">{money(order.total)}</div></td><td className="px-4 py-3"><div className="max-w-[210px] truncate text-gray-700">{order.address?.address || 'Address unavailable'}</div><div className="text-xs text-gray-500">{[order.address?.city, order.address?.pincode].filter(Boolean).join(' · ')}</div>{order.address?.delivery_instructions && <div className="mt-1 max-w-[210px] truncate text-[11px] text-blue-700">Note: {order.address.delivery_instructions}</div>}</td><td className="px-4 py-3 text-gray-700">{order.delivery_boy_id ? (staffById.get(order.delivery_boy_id) || 'Assigned partner') : <span className="text-amber-700">Unassigned</span>}</td><td className="px-4 py-3"><div className="font-medium text-gray-800">{shipment?.carrier || order.courier || '—'}</div><div className="text-xs text-gray-500">{shipment?.tracking_number || order.tracking_number || 'No tracking number'}</div></td><td className="px-4 py-3"><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">{order.status}</span><div className="mt-1 text-[11px] text-gray-400">{shipment?.status?.replaceAll('_', ' ') || 'Order lifecycle'}</div></td><td className="px-4 py-3 text-xs text-gray-600">{shipment?.estimated_delivery_at || order.estimated_delivery_at ? new Date(shipment?.estimated_delivery_at || order.estimated_delivery_at || '').toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not set'}</td><td className="px-4 py-3"><button type="button" onClick={() => openShipment(order)} disabled={!canManage || !schemaAvailable || order.status === 'Delivered'} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-40">Manage tracking</button></td></tr>; })}</tbody></table></div>}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2"><div><h2 className="font-bold text-gray-900">Delivery exceptions</h2><p className="mt-0.5 text-xs text-gray-500">Issues reported by delivery partners.</p></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">{exceptions.length} open</span></div>
          {!schemaAvailable ? <p className="text-sm text-gray-500">Available after the Part 08 migration.</p> : exceptions.length === 0 ? <div className="rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-500"><CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-500" />No open delivery exceptions.</div> : <div className="space-y-3">{exceptions.map((exception) => { const order = orders.find((item) => item.id === exception.order_id); return <div key={exception.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50/40 p-3"><div className="min-w-0"><div className="flex items-center gap-2 text-sm font-semibold text-gray-900"><AlertTriangle className="h-4 w-4 text-amber-600" />{exception.exception_code.replaceAll('_', ' ')} · #{order?.order_number || exception.order_id.slice(0,8)}</div><p className="mt-1 text-xs text-gray-600">{exception.description}</p><p className="mt-1 text-[11px] text-gray-400">{new Date(exception.created_at).toLocaleString('en-IN')}</p></div>{canManage && <button type="button" onClick={() => void resolveException(exception.id)} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700">Resolve</button>}</div>; })}</div>}
        </section>

        <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2"><div><h2 className="font-bold text-gray-900">Service zones</h2><p className="mt-0.5 text-xs text-gray-500">Postal-code coverage and delivery pricing.</p></div>{canManage && <button type="button" onClick={() => setShowZoneForm(true)} disabled={!schemaAvailable} className="inline-flex items-center gap-1 rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"><Plus className="h-3.5 w-3.5" /> Add zone</button>}</div>
          {!schemaAvailable ? <p className="text-sm text-gray-500">Available after the Part 08 migration.</p> : zones.length === 0 ? <p className="rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-500">No delivery zones configured yet.</p> : <div className="space-y-2">{zones.map((zone) => <div key={zone.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 p-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-gray-900">{zone.name}</span><span className="text-[10px] text-gray-400">{zone.zone_code}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${zone.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{zone.is_active ? 'Active' : 'Paused'}</span></div><p className="mt-1 truncate text-xs text-gray-500">{(zone.postal_codes || []).join(', ')}</p><p className="text-xs text-gray-500">{money(zone.delivery_fee)} · {zone.estimated_min_days}–{zone.estimated_max_days} days</p></div>{canManage && <button type="button" onClick={() => void toggleZone(zone)} className="shrink-0 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-gray-600">{zone.is_active ? 'Pause' : 'Activate'}</button>}</div>)}</div>}
        </section>
      </div>

      {shipmentOrder && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShipmentOrder(null); }}><form onSubmit={saveShipment} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Shipment setup</p><h2 className="text-lg font-bold text-gray-900">Order #{shipmentOrder.order_number}</h2></div><button type="button" onClick={() => setShipmentOrder(null)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-gray-600">Carrier<input value={shipmentForm.carrier} onChange={(event) => setShipmentForm((current) => ({ ...current, carrier: event.target.value }))} placeholder="e.g. In-house delivery" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600">Tracking number<input value={shipmentForm.tracking_number} onChange={(event) => setShipmentForm((current) => ({ ...current, tracking_number: event.target.value }))} placeholder="Tracking / consignment ID" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600 sm:col-span-2">Tracking URL (HTTPS)<input type="url" value={shipmentForm.tracking_url} onChange={(event) => setShipmentForm((current) => ({ ...current, tracking_url: event.target.value }))} placeholder="https://carrier.example/track/..." className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600 sm:col-span-2">Estimated delivery<input type="datetime-local" value={shipmentForm.estimated_delivery} onChange={(event) => setShipmentForm((current) => ({ ...current, estimated_delivery: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label></div><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setShipmentOrder(null)} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Cancel</button><button disabled={saving} className="rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save shipment'}</button></div></form></div>}

      {showZoneForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowZoneForm(false); }}><form onSubmit={saveZone} className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-gray-900">Create delivery zone</h2><button type="button" onClick={() => setShowZoneForm(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-gray-600">Zone code<input required value={zoneForm.zone_code} onChange={(event) => setZoneForm((current) => ({ ...current, zone_code: event.target.value.toUpperCase() }))} placeholder="PATNA-CENTRAL" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600">Zone name<input required value={zoneForm.name} onChange={(event) => setZoneForm((current) => ({ ...current, name: event.target.value }))} placeholder="Patna Central" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600 sm:col-span-2">Postal codes (comma or space separated)<textarea required rows={2} value={zoneForm.postal_codes} onChange={(event) => setZoneForm((current) => ({ ...current, postal_codes: event.target.value }))} placeholder="800001, 800004, 800020" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600">Delivery fee (₹)<input type="number" min="0" step="0.01" value={zoneForm.delivery_fee} onChange={(event) => setZoneForm((current) => ({ ...current, delivery_fee: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600">Minimum order (₹)<input type="number" min="0" step="0.01" value={zoneForm.minimum_order_value} onChange={(event) => setZoneForm((current) => ({ ...current, minimum_order_value: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600">Free delivery above (₹)<input type="number" min="0" step="0.01" value={zoneForm.free_delivery_threshold} onChange={(event) => setZoneForm((current) => ({ ...current, free_delivery_threshold: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold text-gray-600">Min days<input type="number" min="0" max="60" value={zoneForm.estimated_min_days} onChange={(event) => setZoneForm((current) => ({ ...current, estimated_min_days: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label><label className="text-xs font-semibold text-gray-600">Max days<input type="number" min="0" max="90" value={zoneForm.estimated_max_days} onChange={(event) => setZoneForm((current) => ({ ...current, estimated_max_days: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal" /></label></div></div><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setShowZoneForm(false)} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-600">Cancel</button><button disabled={saving} className="rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Creating…' : 'Create zone'}</button></div></form></div>}
    </div>
  );
}
