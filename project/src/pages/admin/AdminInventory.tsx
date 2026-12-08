import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Clock3, Download, Search, RotateCw } from 'lucide-react';
import type { Product } from '@/lib/types';
import { useStore } from '@/store/StoreContext';
import { getAdminCatalog } from '@/lib/commerce';
import { supabase } from '@/lib/supabase';
import InventoryStockCountPanel from '@/components/admin/InventoryStockCountPanel';

type Warehouse = { id: string; name: string; is_default: boolean; is_active: boolean };
type Balance = { product_id: string; warehouse_id: string; on_hand: number };
type InventoryMovement = {
  id: string;
  product_id: string;
  warehouse_id: string;
  movement_type: string;
  quantity_delta: number;
  reference_type: string | null;
  reference_id: string | null;
  reason: string | null;
  created_at: string;
};
type InventoryStatusFilter = 'all' | 'low_stock' | 'out_of_stock';

function csvValue(value: unknown) {
  const text = String(value ?? '');
  const safe = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `\"${safe.replace(/\"/g, '\"\"')}\"`;
}

function exportInventoryCsv(rows: Array<{ product: Product; warehouseStock: number; activeLocationTotal: number }>, warehouseName: string) {
  const headers = ['Product ID', 'Product', 'SKU', 'Warehouse', 'Warehouse Stock', 'Active Locations Total', 'Low Stock Threshold', 'Status'];
  const data = rows.map(({ product, warehouseStock, activeLocationTotal }) => [
    product.id, product.name, product.sku || product.barcode || '', warehouseName,
    warehouseStock, activeLocationTotal, product.low_stock_threshold,
    warehouseStock <= 0 ? 'Out of Stock' : warehouseStock <= product.low_stock_threshold ? 'Low Stock' : 'In Stock',
  ]);
  const csv = [headers, ...data].map((row) => row.map(csvValue).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `daily-shop-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminInventory() {
  const { showToast } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [warehouseId, setWarehouseId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<InventoryStatusFilter>('all');
  const [page, setPage] = useState(1);
  const [adjustments, setAdjustments] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [warehouseFormVisible, setWarehouseFormVisible] = useState(false);
  const [warehouseForm, setWarehouseForm] = useState({ name: '', address: '' });
  const [warehouseSaving, setWarehouseSaving] = useState(false);
  const [defaultSaving, setDefaultSaving] = useState(false);
  const [transferProductId, setTransferProductId] = useState<string | null>(null);
  const [transferDestination, setTransferDestination] = useState('');
  const [transferQuantity, setTransferQuantity] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferSaving, setTransferSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [{ products: catalog }, { data: warehouseData, error: warehouseError }, { data: balanceData, error: balanceError }, { data: movementData, error: movementError }] = await Promise.all([
        getAdminCatalog(),
        supabase.from('warehouses').select('id, name, is_default, is_active').order('name'),
        supabase.from('inventory_balances').select('product_id, warehouse_id, on_hand'),
        supabase.from('inventory_movements').select('id, product_id, warehouse_id, movement_type, quantity_delta, reference_type, reference_id, reason, created_at').order('created_at', { ascending: false }).limit(50),
      ]);
      if (warehouseError) throw warehouseError;
      if (balanceError) throw balanceError;
      if (movementError) throw movementError;
      const availableWarehouses = (warehouseData || []) as Warehouse[];
      setProducts([...catalog].sort((a, b) => a.name.localeCompare(b.name)));
      setWarehouses(availableWarehouses);
      setBalances((balanceData || []) as Balance[]);
      setMovements((movementData || []) as InventoryMovement[]);
      const activeWarehouses = availableWarehouses.filter((warehouse) => warehouse.is_active);
      setWarehouseId((current) => activeWarehouses.some((warehouse) => warehouse.id === current)
        ? current
        : activeWarehouses.find((warehouse) => warehouse.is_default)?.id || activeWarehouses[0]?.id || '');
      setLoadError('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Inventory could not be loaded.';
      setLoadError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); }, [search, statusFilter, warehouseId]);

  const activeWarehouses = useMemo(() => warehouses.filter((warehouse) => warehouse.is_active), [warehouses]);
  const activeWarehouseIds = useMemo(() => new Set(activeWarehouses.map((warehouse) => warehouse.id)), [activeWarehouses]);
  const balanceByProduct = useMemo(
    () => new Map(balances.filter((balance) => balance.warehouse_id === warehouseId).map((balance) => [balance.product_id, balance.on_hand])),
    [balances, warehouseId],
  );
  const activeLocationTotalByProduct = useMemo(() => {
    const totals = new Map<string, number>();
    balances.forEach((balance) => {
      if (!activeWarehouseIds.has(balance.warehouse_id)) return;
      totals.set(balance.product_id, (totals.get(balance.product_id) || 0) + balance.on_hand);
    });
    return totals;
  }, [activeWarehouseIds, balances]);
  const filtered = products.filter((product) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [product.name, product.sku || '', product.barcode || '', product.brand || '']
      .some((value) => value.toLowerCase().includes(query));
    const stock = balanceByProduct.get(product.id) || 0;
    const matchesStatus = !warehouseId || statusFilter === 'all'
      || (statusFilter === 'low_stock' && stock > 0 && stock <= product.low_stock_threshold)
      || (statusFilter === 'out_of_stock' && stock <= 0);
    return matchesSearch && matchesStatus;
  }).sort((a, b) => (balanceByProduct.get(a.id) || 0) - (balanceByProduct.get(b.id) || 0));

  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleProducts = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const stockStatus = (stock: number, threshold: number) => {
    if (stock <= 0) return { label: 'Out of Stock', color: 'bg-red-100 text-red-700' };
    if (stock <= threshold) return { label: 'Low Stock', color: 'bg-orange-100 text-orange-700' };
    return { label: 'In Stock', color: 'bg-green-100 text-green-700' };
  };

  const activeProducts = products.filter((product) => product.is_active);
  const totalActiveUnits = activeProducts.reduce((sum, product) => sum + (activeLocationTotalByProduct.get(product.id) || 0), 0);
  const selectedWarehouseLow = activeProducts.filter((product) => {
    const stock = balanceByProduct.get(product.id) || 0;
    return stock > 0 && stock <= product.low_stock_threshold;
  }).length;
  const selectedWarehouseOut = activeProducts.filter((product) => (balanceByProduct.get(product.id) || 0) <= 0).length;
  const selectedWarehouseName = warehouses.find((warehouse) => warehouse.id === warehouseId)?.name || 'No active warehouse';

  const exportInventory = () => {
    if (!warehouseId) {
      showToast('Select an active warehouse before exporting inventory.', 'error');
      return;
    }
    exportInventoryCsv(filtered.map((product) => ({
      product,
      warehouseStock: balanceByProduct.get(product.id) || 0,
      activeLocationTotal: activeLocationTotalByProduct.get(product.id) || 0,
    })), selectedWarehouseName);
    showToast(`Exported ${filtered.length} inventory row(s).`);
  };

  const movementProductName = (movement: InventoryMovement) => products.find((product) => product.id === movement.product_id)?.name || 'Product no longer available';
  const movementWarehouseName = (movement: InventoryMovement) => {
    const warehouse = warehouses.find((item) => item.id === movement.warehouse_id);
    if (!warehouse) return 'Unknown warehouse';
    return warehouse.is_active ? warehouse.name : `${warehouse.name} (inactive)`;
  };

  const applyAdjustment = async (product: Product) => {
    const entered = Number(adjustments[product.id]);
    const reason = reasons[product.id]?.trim();
    if (!Number.isInteger(entered) || entered === 0 || !reason) {
      showToast('Enter a non-zero whole-number adjustment and a reason. Use a negative quantity to reduce stock.', 'error');
      return;
    }
    if (!warehouseId) {
      showToast('Create an active warehouse before adjusting stock.', 'error');
      return;
    }
    setSavingId(product.id);
    try {
      const { error } = await supabase.rpc('apply_inventory_adjustment', {
        p_product_id: product.id,
        p_warehouse_id: warehouseId,
        p_quantity_delta: entered,
        p_reason: reason,
      });
      if (error) throw error;
      setAdjustments((current) => ({ ...current, [product.id]: '' }));
      setReasons((current) => ({ ...current, [product.id]: '' }));
      showToast('Inventory ledger updated.');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Stock adjustment failed.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const createWarehouse = async () => {
    const name = warehouseForm.name.trim();
    if (!name) {
      showToast('Warehouse name is required.', 'error');
      return;
    }
    setWarehouseSaving(true);
    try {
      const { error } = await supabase.from('warehouses').insert({
        name,
        address: warehouseForm.address.trim() || null,
      });
      if (error) throw error;
      setWarehouseForm({ name: '', address: '' });
      setWarehouseFormVisible(false);
      showToast('Warehouse created.');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Warehouse could not be created.', 'error');
    } finally {
      setWarehouseSaving(false);
    }
  };

  const setDefaultWarehouse = async () => {
    if (!warehouseId || defaultSaving) return;
    setDefaultSaving(true);
    try {
      const { error } = await supabase.rpc('set_default_warehouse', { p_warehouse_id: warehouseId });
      if (error) throw error;
      showToast('Default warehouse updated.');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Default warehouse could not be updated.', 'error');
    } finally {
      setDefaultSaving(false);
    }
  };

  const transferStock = async () => {
    if (!transferProductId || !warehouseId || !transferDestination) return;
    const quantity = Number(transferQuantity);
    if (!Number.isInteger(quantity) || quantity <= 0 || !transferReason.trim()) {
      showToast('Enter a positive whole-number quantity and transfer reason.', 'error');
      return;
    }
    setTransferSaving(true);
    try {
      const { error } = await supabase.rpc('transfer_inventory', {
        p_product_id: transferProductId,
        p_from_warehouse_id: warehouseId,
        p_to_warehouse_id: transferDestination,
        p_quantity: quantity,
        p_reason: transferReason.trim(),
      });
      if (error) throw error;
      setTransferProductId(null);
      setTransferQuantity('');
      setTransferReason('');
      showToast('Warehouse transfer recorded in the inventory ledger.');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Warehouse transfer failed.', 'error');
    } finally {
      setTransferSaving(false);
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#899188]">Retail operations</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Inventory control tower</h1>
          <p className="mt-1 text-sm text-gray-500">Warehouse stock, movement history, adjustments and transfer controls.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportInventory} disabled={!warehouseId || loading} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"><Download className="h-4 w-4" /> Export CSV</button>
          <button type="button" onClick={() => setWarehouseFormVisible((visible) => !visible)} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">Add warehouse</button>
          <button type="button" onClick={() => void load()} className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
            <RotateCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      </div>

      {warehouseFormVisible && (
        <div className="mb-4 grid gap-2 rounded-xl bg-white p-4 shadow-sm ring-1 ring-gray-100 sm:grid-cols-[1fr_2fr_auto]">
          <input value={warehouseForm.name} onChange={(event) => setWarehouseForm((current) => ({ ...current, name: event.target.value }))} placeholder="Warehouse name *" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <input value={warehouseForm.address} onChange={(event) => setWarehouseForm((current) => ({ ...current, address: event.target.value }))} placeholder="Address / notes" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
          <button disabled={warehouseSaving} onClick={() => void createWarehouse()} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{warehouseSaving ? 'Saving…' : 'Save warehouse'}</button>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-xs font-medium text-gray-500">Active SKUs</p><p className="mt-1 text-2xl font-bold text-gray-900">{activeProducts.length}</p><p className="mt-1 text-xs text-gray-400">Across active locations</p></div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4"><p className="text-xs font-medium text-gray-500">On-hand units</p><p className="mt-1 text-2xl font-bold text-gray-900">{totalActiveUnits.toLocaleString()}</p><p className="mt-1 text-xs text-gray-400">Across active warehouses; reservations are not deducted</p></div>
        <div className="rounded-2xl border border-amber-100 bg-amber-50/70 p-4"><p className="text-xs font-medium text-amber-900">Low stock</p><p className="mt-1 text-2xl font-bold text-amber-900">{warehouseId ? selectedWarehouseLow : '—'}</p><p className="mt-1 text-xs text-amber-800">{warehouseId ? selectedWarehouseName : 'Select an active location'}</p></div>
        <div className="rounded-2xl border border-red-100 bg-red-50/70 p-4"><p className="text-xs font-medium text-red-900">Out of stock</p><p className="mt-1 text-2xl font-bold text-red-900">{warehouseId ? selectedWarehouseOut : '—'}</p><p className="mt-1 text-xs text-red-800">{warehouseId ? selectedWarehouseName : 'Select an active location'}</p></div>
      </div>

      <div className="mb-4 grid gap-2 rounded-2xl border border-gray-100 bg-white p-3 lg:grid-cols-[minmax(200px,1.6fr)_minmax(160px,1fr)_minmax(150px,0.8fr)_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <input aria-label="Search inventory" placeholder="Search name, brand, SKU or barcode..." value={search} onChange={(event) => setSearch(event.target.value)} className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-green-600" />
        </div>
        <select aria-label="Select warehouse" value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)} className="min-w-0 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-600">
          {activeWarehouses.length === 0 && <option value="">No active warehouses</option>}
          {activeWarehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}{warehouse.is_default ? ' (default)' : ''}</option>)}
        </select>
        <select aria-label="Filter inventory status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as InventoryStatusFilter)} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-600">
          <option value="all">All stock states</option><option value="low_stock">Low stock</option><option value="out_of_stock">Out of stock</option>
        </select>
        {warehouseId && !activeWarehouses.find((warehouse) => warehouse.id === warehouseId)?.is_default && <button type="button" onClick={() => void setDefaultWarehouse()} disabled={defaultSaving} className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">{defaultSaving ? 'Saving…' : 'Set default warehouse'}</button>}
      </div>

      {transferProductId && (
        <div className="mb-4 grid gap-2 rounded-xl border border-blue-100 bg-blue-50 p-4 sm:grid-cols-[minmax(0,1.3fr)_1fr_100px_minmax(0,1.5fr)_auto_auto]">
          <div className="self-center text-sm font-semibold text-blue-900">{products.find((product) => product.id === transferProductId)?.name}</div>
          <select value={transferDestination} onChange={(event) => setTransferDestination(event.target.value)} className="rounded-lg border border-blue-200 bg-white px-2 py-2 text-sm">
            <option value="">Destination</option>
            {activeWarehouses.filter((warehouse) => warehouse.id !== warehouseId).map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
          </select>
          <input type="number" min="1" step="1" value={transferQuantity} onChange={(event) => setTransferQuantity(event.target.value)} placeholder="Qty" className="rounded-lg border border-blue-200 px-2 py-2 text-sm" />
          <input value={transferReason} onChange={(event) => setTransferReason(event.target.value)} placeholder="Transfer reason" className="rounded-lg border border-blue-200 px-2 py-2 text-sm" />
          <button disabled={transferSaving} onClick={() => void transferStock()} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{transferSaving ? 'Saving…' : 'Transfer'}</button>
          <button onClick={() => setTransferProductId(null)} className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-800">Cancel</button>
        </div>
      )}

      {!warehouseId && !loadError && !loading && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">No active warehouse is configured. Create or reactivate a warehouse before receiving, adjusting or transferring stock. Historical stock movements remain available below.</div>
      )}

      {loadError ? (
        <div role="alert" className="mb-4 rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700"><p className="font-semibold">Inventory could not be loaded</p><p className="mt-1">{loadError}</p><button type="button" onClick={() => void load()} className="mt-2 font-semibold underline">Try again</button></div>
      ) : loading ? (
        <div className="space-y-3">{Array.from({ length: 5 }).map((_, index) => <div key={index} className="h-16 animate-pulse rounded-xl bg-gray-100" />)}</div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-gray-100 shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-semibold uppercase text-gray-500">
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Warehouse Qty</th>
                <th className="px-4 py-3">Active Locations</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Receive / Adjust</th>
                <th className="px-4 py-3">Move</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-sm text-gray-500">{products.length === 0 ? 'No products are available in the catalogue.' : 'No products match the current search and stock filters.'}</td></tr>}
              {visibleProducts.map((product) => {
                const stock = balanceByProduct.get(product.id) || 0;
                const status = stockStatus(stock, product.low_stock_threshold);
                return (
                  <tr key={product.id} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {product.image && <img src={product.image} alt="" className="h-10 w-10 rounded-lg object-cover" />}
                        <div>
                          <div className="font-semibold text-gray-900">{product.name}</div>
                          <div className="text-xs text-gray-500">{product.sku || product.barcode || 'No SKU'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{stock}</td>
                    <td className="px-4 py-3 text-gray-600">{activeLocationTotalByProduct.get(product.id) || 0}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${status.color}`}>
                        {status.label === 'Low Stock' && <AlertTriangle className="h-3 w-3" />}{status.label}
                      </span>
                    </td>
                    <td className="min-w-[260px] px-4 py-3">
                      <div className="flex gap-2">
                        <input type="number" step="1" aria-label={`Quantity adjustment for ${product.name}`} value={adjustments[product.id] || ''} onChange={(event) => setAdjustments((current) => ({ ...current, [product.id]: event.target.value }))} placeholder="+/- Qty" className="w-20 rounded-lg border border-gray-200 px-2 py-1.5 outline-none focus:border-green-500" />
                        <input value={reasons[product.id] || ''} onChange={(event) => setReasons((current) => ({ ...current, [product.id]: event.target.value }))} placeholder="Reason" className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2 py-1.5 outline-none focus:border-green-500" />
                        <button disabled={savingId === product.id} onClick={() => void applyAdjustment(product)} className="rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{savingId === product.id ? 'Saving…' : 'Apply'}</button>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {activeWarehouses.length > 1 && (
                        <button onClick={() => {
                          setTransferProductId(product.id);
                          setTransferDestination('');
                          setTransferQuantity('');
                          setTransferReason('');
                        }} className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50">Transfer</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loadError && !loading && filtered.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
          <span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} products</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={currentPage <= 1} className="rounded-lg border border-gray-200 bg-white px-3 py-2 font-semibold text-gray-700 disabled:opacity-40">Previous</button>
            <span>Page {currentPage} of {pageCount}</span>
            <button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={currentPage >= pageCount} className="rounded-lg border border-gray-200 bg-white px-3 py-2 font-semibold text-gray-700 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}

      <InventoryStockCountPanel warehouses={warehouses} />

      <section className="mt-6 overflow-hidden rounded-2xl border border-gray-100 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-4">
          <div>
            <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-gray-500" /><h2 className="text-sm font-bold text-gray-900">Recent stock movements</h2></div>
            <p className="mt-1 text-xs text-gray-500">Latest 50 ledger entries across all locations. Historical inactive locations remain visible.</p>
          </div>
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-600">{movements.length} records</span>
        </div>
        {movements.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-gray-500">No inventory movements have been recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500"><th className="px-4 py-3">When</th><th className="px-4 py-3">Product</th><th className="px-4 py-3">Location</th><th className="px-4 py-3">Movement</th><th className="px-4 py-3">Reference / reason</th></tr></thead>
              <tbody>
                {movements.map((movement) => (
                  <tr key={movement.id} className="border-b border-gray-50 last:border-0">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500">{new Date(movement.created_at).toLocaleString()}</td>
                    <td className="px-4 py-3"><div className="font-semibold text-gray-800">{movementProductName(movement)}</div><div className="text-[11px] text-gray-500">{movement.movement_type.replaceAll('_', ' ')}</div></td>
                    <td className="px-4 py-3 text-xs text-gray-600">{movementWarehouseName(movement)}</td>
                    <td className="px-4 py-3"><span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold ${movement.quantity_delta > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{movement.quantity_delta > 0 ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}{movement.quantity_delta > 0 ? '+' : ''}{movement.quantity_delta}</span></td>
                    <td className="max-w-xs px-4 py-3"><div className="truncate text-xs text-gray-700">{movement.reason || movement.reference_type || '—'}</div>{movement.reference_id && <div className="truncate text-[10px] text-gray-400">{movement.reference_id}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
