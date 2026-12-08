import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Plus, RefreshCw, ScanLine, Search, Trash2 } from 'lucide-react';
import BarcodeScanner from '@/components/BarcodeScanner2';
import { getAdminCatalog, getProductByBarcode } from '@/lib/commerce';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import type { Product } from '@/lib/types';

type Supplier = { id: string; name: string };
type Warehouse = { id: string; name: string; is_default: boolean };
type PurchaseOrder = {
  id: string;
  purchase_order_number: string;
  status: string;
  total: number;
  created_at: string;
  suppliers?: { name: string } | { name: string }[] | null;
};
type PurchaseLine = {
  id: string;
  product_id: string;
  quantity_ordered: number;
  quantity_received: number;
  unit_cost: number;
  products?: { name: string; unit: string | null; barcode: string | null; sku: string | null } | { name: string; unit: string | null; barcode: string | null; sku: string | null }[] | null;
};
type DraftLine = { product_id: string; quantity: string; unit_cost: string; tax_rate: string };
const emptyLine = (): DraftLine => ({ product_id: '', quantity: '1', unit_cost: '', tax_rate: '0' });

export default function AdminPurchasing() {
  const { showToast } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null);
  const [orderLines, setOrderLines] = useState<PurchaseLine[]>([]);
  const [receiptQty, setReceiptQty] = useState<Record<string, string>>({});
  const [warehouseId, setWarehouseId] = useState('');
  const [supplierForm, setSupplierForm] = useState({ name: '', contact_name: '', phone: '', email: '', tax_id: '' });
  const [supplierBusy, setSupplierBusy] = useState(false);
  const [supplierVisible, setSupplierVisible] = useState(false);
  const [draftSupplierId, setDraftSupplierId] = useState('');
  const [draftExpectedAt, setDraftExpectedAt] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLine[]>([emptyLine()]);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lineLoading, setLineLoading] = useState(false);
  const [lineError, setLineError] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderPage, setOrderPage] = useState(1);
  const orderLineRequest = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [
        { products: catalog },
        { data: supplierData, error: supplierError },
        { data: warehouseData, error: warehouseError },
        { data: orderData, error: orderError },
      ] = await Promise.all([
        getAdminCatalog(),
        supabase.from('suppliers').select('id, name').eq('is_active', true).order('name'),
        supabase.from('warehouses').select('id, name, is_default').eq('is_active', true).order('name'),
        supabase.from('purchase_orders').select('id, purchase_order_number, status, total, created_at, suppliers(name)').order('created_at', { ascending: false }).limit(50),
      ]);
      if (supplierError) throw supplierError;
      if (warehouseError) throw warehouseError;
      if (orderError) throw orderError;
      const warehouseRows = (warehouseData || []) as Warehouse[];
      setProducts(catalog.filter((product) => product.is_active));
      setSuppliers((supplierData || []) as Supplier[]);
      setWarehouses(warehouseRows);
      setOrders((orderData || []) as PurchaseOrder[]);
      setWarehouseId((current) => warehouseRows.some((warehouse) => warehouse.id === current)
        ? current
        : warehouseRows.find((warehouse) => warehouse.is_default)?.id || warehouseRows[0]?.id || '');
      setDraftSupplierId((current) => supplierData?.some((supplier) => supplier.id === current)
        ? current
        : supplierData?.[0]?.id || '');
      setLoadError('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Purchasing data could not be loaded.';
      setLoadError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);

  const loadOrderLines = async (order: PurchaseOrder) => {
    const requestId = ++orderLineRequest.current;
    setSelectedOrder(order);
    setOrderLines([]);
    setReceiptQty({});
    setLineError('');
    setLineLoading(true);
    try {
      const { data, error } = await supabase
        .from('purchase_order_items')
        .select('id, product_id, quantity_ordered, quantity_received, unit_cost, products(name, unit, barcode, sku)')
        .eq('purchase_order_id', order.id)
        .order('created_at');
      if (error) throw error;
      if (requestId !== orderLineRequest.current) return;
      const lines = (data || []) as PurchaseLine[];
      setOrderLines(lines);
      setReceiptQty(Object.fromEntries(lines.map((line) => [line.id, '0'])));
    } catch (error) {
      if (requestId !== orderLineRequest.current) return;
      const message = error instanceof Error ? error.message : 'Purchase order lines could not be loaded.';
      setLineError(message);
      showToast(message, 'error');
    } finally {
      if (requestId === orderLineRequest.current) setLineLoading(false);
    }
  };

  const createSupplier = async () => {
    if (!supplierForm.name.trim()) {
      showToast('Supplier name is required.', 'error');
      return;
    }
    setSupplierBusy(true);
    try {
      const { data, error } = await supabase.from('suppliers').insert({
        ...supplierForm,
        name: supplierForm.name.trim(),
        contact_name: supplierForm.contact_name.trim() || null,
        phone: supplierForm.phone.trim() || null,
        email: supplierForm.email.trim() || null,
        tax_id: supplierForm.tax_id.trim() || null,
      }).select('id, name').single();
      if (error) throw error;
      if (!data) throw new Error('Supplier save returned no record.');
      setSuppliers((current) => [...current, data as Supplier].sort((a, b) => a.name.localeCompare(b.name)));
      setDraftSupplierId(data.id);
      setSupplierForm({ name: '', contact_name: '', phone: '', email: '', tax_id: '' });
      setSupplierVisible(false);
      showToast('Supplier saved.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Supplier could not be saved.', 'error');
    } finally {
      setSupplierBusy(false);
    }
  };

  const addDraftLine = () => setDraftLines((current) => [...current, emptyLine()]);
  const updateDraftLine = (index: number, patch: Partial<DraftLine>) => {
    setDraftLines((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  };

  const addProductToDraft = (product: Product) => {
    setDraftLines((current) => {
      const existingIndex = current.findIndex((line) => line.product_id === product.id);
      if (existingIndex >= 0) {
        return current.map((line, index) => index === existingIndex
          ? { ...line, quantity: String(Number(line.quantity || 0) + 1) }
          : line);
      }
      const emptyIndex = current.findIndex((line) => !line.product_id);
      if (emptyIndex >= 0) {
        return current.map((line, index) => index === emptyIndex
          ? { ...line, product_id: product.id, unit_cost: String(product.cost_price || 0) }
          : line);
      }
      return [...current, { ...emptyLine(), product_id: product.id, unit_cost: String(product.cost_price || 0) }];
    });
  };

  const handleBarcode = async (code: string) => {
    try {
      const { product } = await getProductByBarcode(code);
      if (!product || !product.is_active) throw new Error('No active product matches that barcode.');
      addProductToDraft(product);
      showToast(`${product.name} added to the purchase order.`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Barcode could not be matched.', 'error');
    } finally {
      setScannerOpen(false);
    }
  };

  const createPurchaseOrder = async () => {
    const lines = draftLines.filter((line) => line.product_id).map((line) => ({
      product_id: line.product_id,
      quantity: Number(line.quantity),
      unit_cost: Number(line.unit_cost),
      tax_rate: Number(line.tax_rate),
    }));
    if (!draftSupplierId || lines.length === 0 || lines.some((line) =>
      !Number.isInteger(line.quantity) || line.quantity < 1 ||
      !Number.isFinite(line.unit_cost) || line.unit_cost < 0 ||
      !Number.isFinite(line.tax_rate) || line.tax_rate < 0 || line.tax_rate > 100
    )) {
      showToast('Choose a supplier and add valid product quantities, costs, and tax rates.', 'error');
      return;
    }
    setCreatingOrder(true);
    try {
      const { data, error } = await supabase.rpc('create_purchase_order', {
        p_supplier_id: draftSupplierId,
        p_expected_at: draftExpectedAt ? new Date(`${draftExpectedAt}T12:00:00`).toISOString() : null,
        p_lines: lines,
        p_notes: draftNotes.trim() || null,
      });
      if (error || !data) throw error || new Error('Purchase order could not be created.');
      setDraftLines([emptyLine()]);
      setDraftExpectedAt('');
      setDraftNotes('');
      showToast(`Purchase order ${data.purchase_order_number} created.`);
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Purchase order could not be created.', 'error');
    } finally {
      setCreatingOrder(false);
    }
  };

  const receiveStock = async () => {
    if (!selectedOrder || !warehouseId || receiving) return;
    const lines = orderLines
      .map((line) => ({ purchase_order_item_id: line.id, quantity: Number(receiptQty[line.id] || 0) }))
      .filter((line) => line.quantity > 0);
    if (lines.length === 0 || lines.some((line) => !Number.isInteger(line.quantity))) {
      showToast('Enter at least one whole-number quantity to receive.', 'error');
      return;
    }
    if (lines.some((line) => !Number.isInteger(line.quantity) || line.quantity > (orderLines.find((item) => item.id === line.purchase_order_item_id)?.quantity_ordered ?? 0) - (orderLines.find((item) => item.id === line.purchase_order_item_id)?.quantity_received ?? 0))) {
      showToast('A receipt quantity exceeds the outstanding purchase quantity.', 'error');
      return;
    }
    setReceiving(true);
    try {
      const { data, error } = await supabase.rpc('receive_purchase_order', {
        p_purchase_order_id: selectedOrder.id,
        p_warehouse_id: warehouseId,
        p_lines: lines,
        p_notes: null,
      });
      if (error || !data) throw error || new Error('Goods receipt could not be saved.');
      showToast(`Receipt ${data.receipt_number} posted. Inventory balances updated.`);
      const latest = orders.find((order) => order.id === selectedOrder.id);
      await load();
      if (latest) await loadOrderLines({ ...latest, status: data.purchase_order_status });
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Goods receipt could not be saved.', 'error');
    } finally {
      setReceiving(false);
    }
  };

  const draftTotals = useMemo(() => draftLines.reduce((total, line) => {
    const quantity = Number(line.quantity);
    const unitCost = Number(line.unit_cost);
    const taxRate = Number(line.tax_rate);
    if (!line.product_id || !Number.isInteger(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost < 0 || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) return total;
    const lineSubtotal = Math.round(quantity * unitCost * 100) / 100;
    const lineTax = Math.round(lineSubtotal * taxRate) / 100;
    return { subtotal: total.subtotal + lineSubtotal, tax: total.tax + lineTax };
  }, { subtotal: 0, tax: 0 }), [draftLines]);
  const filteredOrders = useMemo(() => {
    const query = orderSearch.trim().toLowerCase();
    return orders.filter((order) => {
      const supplierValue = Array.isArray(order.suppliers) ? order.suppliers[0]?.name : order.suppliers?.name;
      const matchesSearch = !query || [order.purchase_order_number, supplierValue || ''].some((value) => value.toLowerCase().includes(query));
      return matchesSearch && (orderStatusFilter === 'all' || order.status === orderStatusFilter);
    });
  }, [orders, orderSearch, orderStatusFilter]);
  const orderPageSize = 10;
  const orderPageCount = Math.max(1, Math.ceil(filteredOrders.length / orderPageSize));
  const safeOrderPage = Math.min(orderPage, orderPageCount);
  const visibleOrders = filteredOrders.slice((safeOrderPage - 1) * orderPageSize, safeOrderPage * orderPageSize);
  const supplierName = (order: PurchaseOrder) => Array.isArray(order.suppliers) ? order.suppliers[0]?.name || 'Supplier' : order.suppliers?.name || 'Supplier';
  const productName = (line: PurchaseLine) => Array.isArray(line.products) ? line.products[0]?.name || 'Product' : line.products?.name || 'Product';
  const outstanding = (line: PurchaseLine) => line.quantity_ordered - line.quantity_received;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#899188]">Retail operations</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Purchasing & receiving</h1>
          <p className="mt-1 text-sm text-gray-500">Manage suppliers, purchase orders, partial receipts and warehouse stock intake.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
      </header>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-xs text-gray-500">Purchase orders shown</p><p className="mt-1 text-2xl font-bold text-gray-900">{orders.length}</p><p className="text-xs text-gray-400">Latest 50 records</p></div>
        <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4"><p className="text-xs text-blue-800">Awaiting receipt</p><p className="mt-1 text-2xl font-bold text-blue-900">{orders.filter((order) => ['ordered', 'partially_received'].includes(order.status)).length}</p><p className="text-xs text-blue-700">Open purchase orders</p></div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4"><p className="text-xs text-emerald-800">Received</p><p className="mt-1 text-2xl font-bold text-emerald-900">{orders.filter((order) => order.status === 'received').length}</p><p className="text-xs text-emerald-700">Completed receipts</p></div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-xs text-gray-500">Active suppliers</p><p className="mt-1 text-2xl font-bold text-gray-900">{suppliers.length}</p><p className="text-xs text-gray-400">Available for ordering</p></div>
      </div>

      {loadError && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/><div className="min-w-0 flex-1">{loadError}</div><button type="button" onClick={() => void load()} className="shrink-0 font-semibold underline">Retry</button></div>}

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-bold text-gray-900">New purchase order</h2>
            <p className="text-xs text-gray-500">Receipts update stock and create a traceable inventory movement.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setSupplierVisible((visible) => !visible)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700">Supplier</button>
            <button onClick={() => setScannerOpen(true)} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700"><ScanLine className="h-4 w-4" /> Scan product</button>
          </div>
        </div>

        {supplierVisible && (
          <div className="mb-5 grid gap-2 rounded-xl bg-gray-50 p-4 sm:grid-cols-2 lg:grid-cols-6">
            <input aria-label="Supplier name" placeholder="Supplier name *" value={supplierForm.name} onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            <input aria-label="Contact name" placeholder="Contact name" value={supplierForm.contact_name} onChange={(event) => setSupplierForm({ ...supplierForm, contact_name: event.target.value })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            <input aria-label="Supplier phone" placeholder="Phone" value={supplierForm.phone} onChange={(event) => setSupplierForm({ ...supplierForm, phone: event.target.value })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            <input aria-label="Supplier email" type="email" placeholder="Email" value={supplierForm.email} onChange={(event) => setSupplierForm({ ...supplierForm, email: event.target.value })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            <input aria-label="Supplier tax ID" placeholder="Tax ID / GSTIN" value={supplierForm.tax_id} onChange={(event) => setSupplierForm({ ...supplierForm, tax_id: event.target.value })} className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            <button disabled={supplierBusy} onClick={() => void createSupplier()} className="rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{supplierBusy ? 'Saving…' : 'Save supplier'}</button>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <select value={draftSupplierId} onChange={(event) => setDraftSupplierId(event.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm">
            <option value="">Select supplier</option>
            {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
          <input type="date" aria-label="Expected delivery date" value={draftExpectedAt} onChange={(event) => setDraftExpectedAt(event.target.value)} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm" />
        </div>

        <div className="mt-4 space-y-2">
          {draftLines.map((line, index) => (
            <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_100px_130px_100px_40px]">
              <select aria-label={`Purchase product ${index + 1}`} value={line.product_id} onChange={(event) => updateDraftLine(index, { product_id: event.target.value })} className="min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="">Select product</option>
                {products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.barcode || product.sku || 'No barcode'}</option>)}
              </select>
              <input aria-label="Order quantity" type="number" min="1" step="1" value={line.quantity} onChange={(event) => updateDraftLine(index, { quantity: event.target.value })} placeholder="Qty" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
              <input aria-label="Unit cost" type="number" min="0" step="0.01" value={line.unit_cost} onChange={(event) => updateDraftLine(index, { unit_cost: event.target.value })} placeholder="Unit cost ₹" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
              <input aria-label="Tax rate" type="number" min="0" max="100" step="0.01" value={line.tax_rate} onChange={(event) => updateDraftLine(index, { tax_rate: event.target.value })} placeholder="Tax %" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
              <button aria-label="Remove purchase line" onClick={() => setDraftLines((current) => current.length > 1 ? current.filter((_, lineIndex) => lineIndex !== index) : [emptyLine()])} className="grid place-items-center rounded-lg border border-gray-200 text-gray-500 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
        <textarea aria-label="Purchase order internal notes" value={draftNotes} onChange={(event) => setDraftNotes(event.target.value)} rows={2} maxLength={1000} placeholder="Internal notes for this purchase order (optional)" className="mt-3 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm" />
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-gray-50 p-3 text-right">
          <div><p className="text-[11px] text-gray-500">Estimated subtotal</p><p className="mt-1 text-sm font-semibold text-gray-900">₹{draftTotals.subtotal.toFixed(2)}</p></div>
          <div><p className="text-[11px] text-gray-500">Estimated tax</p><p className="mt-1 text-sm font-semibold text-gray-900">₹{draftTotals.tax.toFixed(2)}</p></div>
          <div><p className="text-[11px] text-gray-500">Estimated total</p><p className="mt-1 text-base font-bold text-gray-900">₹{(draftTotals.subtotal + draftTotals.tax).toFixed(2)}</p></div>
        </div>
        <p className="mt-2 text-[11px] text-gray-400">Estimate only. The database calculates and stores the authoritative purchase-order totals.</p>
        <div className="mt-4 flex flex-wrap justify-between gap-3">
          <button onClick={addDraftLine} className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700"><Plus className="h-4 w-4" /> Add line</button>
          <button disabled={creatingOrder || loading} onClick={() => void createPurchaseOrder()} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{creatingOrder ? 'Creating…' : 'Create purchase order'}</button>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-gray-900">Purchase orders</h2><span className="text-xs text-gray-500">{filteredOrders.length} matching</span></div>
          <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px]">
            <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"/><input aria-label="Search purchase orders" placeholder="Search PO number or supplier..." value={orderSearch} onChange={(event) => { setOrderSearch(event.target.value); setOrderPage(1); }} className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-3 text-sm"/></div>
            <select aria-label="Filter purchase order status" value={orderStatusFilter} onChange={(event) => { setOrderStatusFilter(event.target.value); setOrderPage(1); }} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm"><option value="all">All statuses</option><option value="ordered">Ordered</option><option value="partially_received">Partially received</option><option value="received">Received</option><option value="cancelled">Cancelled</option></select>
          </div>
          {loading ? <p className="text-sm text-gray-500">Loading…</p> : orders.length === 0 ? <p className="text-sm text-gray-500">No purchase orders yet.</p> : filteredOrders.length === 0 ? <p className="rounded-lg bg-gray-50 p-4 text-sm text-gray-500">No purchase orders match these filters.</p> : (
            <div className="space-y-2">
              {visibleOrders.map((order) => (
                <button key={order.id} onClick={() => void loadOrderLines(order)} className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left ${selectedOrder?.id === order.id ? 'border-green-500 bg-green-50' : 'border-gray-100 hover:bg-gray-50'}`}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-gray-900">{order.purchase_order_number}</span>
                    <span className="block text-xs text-gray-500">{supplierName(order)} · {new Date(order.created_at).toLocaleDateString('en-IN')}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs font-semibold capitalize text-gray-700">{order.status.replace('_', ' ')}</span>
                    <span className="text-xs text-gray-500">₹{Number(order.total).toFixed(2)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {!loading && filteredOrders.length > 0 && <div className="mt-3 flex items-center justify-between text-xs text-gray-500"><span>Page {safeOrderPage} of {orderPageCount}</span><div className="flex gap-2"><button type="button" onClick={() => setOrderPage((value) => Math.max(1, value - 1))} disabled={safeOrderPage <= 1} className="rounded-lg border border-gray-200 px-3 py-1.5 font-semibold disabled:opacity-40">Previous</button><button type="button" onClick={() => setOrderPage((value) => Math.min(orderPageCount, value + 1))} disabled={safeOrderPage >= orderPageCount} className="rounded-lg border border-gray-200 px-3 py-1.5 font-semibold disabled:opacity-40">Next</button></div></div>}
        </section>

        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-gray-900">Receive goods</h2>
              <p className="text-xs text-gray-500">Receive all or part of the outstanding quantities.</p>
            </div>
            <select aria-label="Receipt destination warehouse" value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} disabled={warehouses.length === 0} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm disabled:bg-gray-100">
              {warehouses.length === 0 && <option value="">No active warehouse</option>}
              {warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
            </select>
          </div>
          {!warehouseId && <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">An active warehouse is required before posting receipts.</p>}
          {lineError && <div role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{lineError}<button type="button" onClick={() => selectedOrder && void loadOrderLines(selectedOrder)} className="ml-2 font-semibold underline">Retry</button></div>}
          {!selectedOrder ? <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">Select a purchase order to inspect and receive its lines.</p> : lineLoading ? <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-500">Loading purchase order lines…</p> : orderLines.length === 0 ? <p className="text-sm text-gray-500">This purchase order has no lines.</p> : (
            <>
              <div className="space-y-2">
                {orderLines.map((line) => {
                  const remaining = outstanding(line);
                  const productNameValue = productName(line);
                  return (
                    <div key={line.id} className="grid items-center gap-2 rounded-xl border border-gray-100 p-3 sm:grid-cols-[minmax(0,1fr)_90px_95px]">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-gray-900">{productNameValue}</div>
                        <div className="text-xs text-gray-500">Ordered {line.quantity_ordered} · Received {line.quantity_received} · Outstanding {remaining}</div>
                      </div>
                      <input aria-label={`Receive quantity for ${productNameValue}`} type="number" min="0" max={remaining} step="1" disabled={remaining === 0 || selectedOrder.status === 'cancelled'} value={receiptQty[line.id] || '0'} onChange={(event) => setReceiptQty((current) => ({ ...current, [line.id]: event.target.value }))} className="w-full rounded-lg border border-gray-200 px-2 py-2 text-sm" />
                      <span className="text-xs text-gray-500">Unit cost ₹{Number(line.unit_cost).toFixed(2)}</span>
                    </div>
                  );
                })}
              </div>
              <button disabled={receiving || !warehouseId || selectedOrder.status === 'received' || selectedOrder.status === 'cancelled'} onClick={() => void receiveStock()} className="mt-4 w-full rounded-lg bg-green-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{receiving ? 'Posting receipt…' : 'Post goods receipt'}</button>
            </>
          )}
        </section>
      </div>
      {scannerOpen && <BarcodeScanner onDetected={(code) => void handleBarcode(code)} onClose={() => setScannerOpen(false)} />}
    </div>
  );
}
