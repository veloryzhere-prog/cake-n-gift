import { useCallback, useEffect, useState } from 'react';
import { CheckCheck, ClipboardCheck, Plus, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';

type Warehouse = { id: string; name: string; is_active: boolean };
type Count = { id: string; count_number: string; warehouse_id: string; status: string; created_at: string };
type Line = { id: string; product_id: string; expected_quantity: number; counted_quantity: number | null; products?: { name: string; sku: string | null } | { name: string; sku: string | null }[] | null };

export default function InventoryStockCountPanel({ warehouses }: { warehouses: Warehouse[] }) {
  const { showToast } = useStore();
  const [counts, setCounts] = useState<Count[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadCounts = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('inventory_stock_counts').select('id,count_number,warehouse_id,status,created_at').order('created_at', { ascending: false }).limit(30);
    if (error) showToast(error.message, 'error');
    else {
      const rows = (data || []) as Count[];
      setCounts(rows);
      setSelectedId((current) => rows.some((row) => row.id === current) ? current : rows.find((row) => row.status === 'counting')?.id || '');
    }
    setLoading(false);
  }, [showToast]);

  const loadLines = useCallback(async (id: string) => {
    if (!id) { setLines([]); return; }
    const { data, error } = await supabase.from('inventory_stock_count_lines').select('id,product_id,expected_quantity,counted_quantity,products(name,sku)').eq('stock_count_id', id).order('products(name)');
    if (error) { showToast(error.message, 'error'); return; }
    const rows = (data || []) as Line[];
    setLines(rows);
    setDrafts(Object.fromEntries(rows.map((line) => [line.id, line.counted_quantity == null ? '' : String(line.counted_quantity)])));
  }, [showToast]);

  useEffect(() => { void loadCounts(); }, [loadCounts]);
  useEffect(() => { void loadLines(selectedId); }, [selectedId, loadLines]);

  const createCount = async () => {
    const warehouse = warehouses.find((item) => item.is_active);
    if (!warehouse) { showToast('Create an active warehouse first.', 'error'); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('create_inventory_stock_count', { p_warehouse_id: warehouse.id, p_notes: notes.trim() || null });
    if (error) showToast(error.message, 'error');
    else { setNotes(''); await loadCounts(); setSelectedId(data as string); showToast('Stock count created. Enter the physical quantity for every product.'); }
    setBusy(false);
  };

  const saveLine = async (line: Line) => {
    const raw = drafts[line.id];
    if (raw === '' || !Number.isInteger(Number(raw)) || Number(raw) < 0) { showToast('Enter a whole number, including zero.', 'error'); return; }
    setBusy(true);
    const { error } = await supabase.rpc('record_inventory_stock_count_line', { p_line_id: line.id, p_counted_quantity: Number(raw) });
    if (error) showToast(error.message, 'error');
    else { setLines((current) => current.map((item) => item.id === line.id ? { ...item, counted_quantity: Number(raw) } : item)); showToast('Count saved.'); }
    setBusy(false);
  };

  const finalize = async () => {
    if (!selectedId || lines.length === 0 || lines.some((line) => line.counted_quantity == null)) { showToast('Save a physical count for every product before finalizing.', 'error'); return; }
    if (!window.confirm('Finalize this stock count? Differences will be posted to inventory and cannot be edited.')) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('finalize_inventory_stock_count', { p_stock_count_id: selectedId });
    if (error) showToast(error.message, 'error');
    else { showToast(`Stock count finalized. ${Number((data as { adjusted_products?: number })?.adjusted_products || 0)} product balance(s) reconciled.`); await loadCounts(); }
    setBusy(false);
  };

  const selected = counts.find((count) => count.id === selectedId);
  const counted = lines.filter((line) => line.counted_quantity != null).length;
  return <section className="mt-6 overflow-hidden rounded-2xl border border-gray-100 bg-white">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4">
      <div><div className="flex items-center gap-2"><ClipboardCheck className="h-4 w-4 text-gray-600"/><h2 className="text-sm font-bold text-gray-900">Physical stock counts</h2></div><p className="mt-1 text-xs text-gray-500">Snapshot a warehouse, enter counted quantities, then reconcile differences to the stock ledger.</p></div>
      <button onClick={() => void loadCounts()} disabled={loading} className="rounded-lg border border-gray-200 p-2 text-gray-600" aria-label="Refresh stock counts"><RefreshCw size={15}/></button>
    </div>
    <div className="grid gap-3 border-b border-gray-100 p-4 md:grid-cols-[1fr_2fr_auto]">
      <select aria-label="Select stock count" value={selectedId} onChange={(event) => setSelectedId(event.target.value)} className="rounded-lg border border-gray-200 px-3 py-2 text-sm"><option value="">Select a count</option>{counts.map((count) => <option key={count.id} value={count.id}>{count.count_number} · {count.status}</option>)}</select>
      <input value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} placeholder="New count notes (optional)" className="rounded-lg border border-gray-200 px-3 py-2 text-sm"/>
      <button onClick={() => void createCount()} disabled={busy || !warehouses.some((item) => item.is_active)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Plus size={15}/> Start count</button>
    </div>
    {selected && <>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-gray-500"><span>{selected.count_number} · {warehouses.find((item) => item.id === selected.warehouse_id)?.name || 'Warehouse'} · {counted}/{lines.length} counted</span>{selected.status === 'counting' && <button disabled={busy || counted !== lines.length || lines.length === 0} onClick={() => void finalize()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white disabled:opacity-40"><CheckCheck size={14}/> Finalize & reconcile</button>}<span className="rounded-full bg-gray-100 px-2 py-1 font-semibold">{selected.status}</span></div>
      <div className="max-h-80 overflow-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-gray-50 text-left text-[11px] uppercase text-gray-500"><tr><th className="px-4 py-2">Product</th><th className="px-4 py-2">Expected</th><th className="px-4 py-2">Physical count</th><th className="px-4 py-2">Action</th></tr></thead><tbody>{lines.map((line) => { const product = Array.isArray(line.products) ? line.products[0] : line.products; return <tr key={line.id} className="border-t border-gray-100"><td className="px-4 py-2"><div className="font-medium">{product?.name || 'Product'}</div><div className="text-[10px] text-gray-400">{product?.sku || ''}</div></td><td className="px-4 py-2 tabular-nums">{line.expected_quantity}</td><td className="px-4 py-2"><input aria-label={`Physical count for ${product?.name || 'product'}`} type="number" min="0" step="1" disabled={selected.status !== 'counting' || busy} value={drafts[line.id] ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [line.id]: event.target.value }))} className="w-24 rounded-lg border border-gray-200 px-2 py-1.5"/></td><td className="px-4 py-2">{selected.status === 'counting' && <button disabled={busy} onClick={() => void saveLine(line)} className="rounded-md border border-gray-200 px-3 py-1.5 text-xs font-semibold">Save</button>}</td></tr>; })}</tbody></table></div>
    </>}
    {!selected && <p className="px-4 py-8 text-center text-sm text-gray-500">No stock count selected. Start a count to begin a physical inventory reconciliation.</p>}
  </section>;
}
