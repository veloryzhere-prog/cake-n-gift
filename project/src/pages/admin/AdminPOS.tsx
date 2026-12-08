import { useCallback, useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Printer, ScanLine, Search, Trash2 } from 'lucide-react';
import BarcodeScanner from '@/components/BarcodeScanner2';
import { getAdminCatalog, getProductByBarcode } from '@/lib/commerce';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { clearIdempotencyKey, getIdempotencyKey } from '@/lib/idempotency';
import { useStore } from '@/store/StoreContext';
import type { Product } from '@/lib/types';

type SaleLine = { product: Product; quantity: number };
type Receipt = {
  id: string;
  order_number: string;
  total: number;
  method: string;
  change: number;
  items: { id: string; name: string; quantity: number; price: number }[];
};

export default function AdminPOS() {
  const { showToast, userId } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<SaleLine[]>([]);
  const [query, setQuery] = useState('');
  const [barcode, setBarcode] = useState('');
  const [method, setMethod] = useState('Cash');
  const [tendered, setTendered] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const { products: catalog } = await getAdminCatalog();
      setProducts(catalog.filter((product) => product.is_active && product.stock > 0));
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Products could not be loaded.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void loadProducts(); }, [loadProducts]);

  const subtotal = useMemo(
    () => cart.reduce((total, line) => total + Number(line.product.price) * line.quantity, 0),
    [cart],
  );

  useEffect(() => {
    if (tendered === '' || method !== 'Cash') setTendered(String(subtotal));
  }, [subtotal, method, tendered]);

  const change = Math.max(0, Number(tendered || 0) - subtotal);
  const filtered = products.filter((product) =>
    product.name.toLowerCase().includes(query.toLowerCase()) ||
    (product.sku || '').toLowerCase().includes(query.toLowerCase()) ||
    (product.barcode || '').toLowerCase().includes(query.toLowerCase())
  );

  const addProduct = (product: Product) => {
    if (product.stock <= 0) {
      showToast(`${product.name} is out of stock.`, 'error');
      return;
    }
    const existing = cart.find((line) => line.product.id === product.id);
    if (existing && existing.quantity >= product.stock) {
      showToast(`Only ${product.stock} units of ${product.name} are available.`, 'error');
      return;
    }
    setReceipt(null);
    setCart((current) => existing
      ? current.map((line) => line.product.id === product.id ? { ...line, quantity: line.quantity + 1 } : line)
      : [...current, { product, quantity: 1 }]);
  };

  const adjustQuantity = (productId: string, delta: number) => {
    setCart((current) => current.flatMap((line) => {
      if (line.product.id !== productId) return [line];
      const quantity = line.quantity + delta;
      if (quantity <= 0) return [];
      if (quantity > line.product.stock) {
        showToast(`Only ${line.product.stock} units are available.`, 'error');
        return [line];
      }
      return [{ ...line, quantity }];
    }));
  };

  const addBarcode = async (value: string) => {
    const code = value.trim();
    if (!code) return;
    try {
      const { product } = await getProductByBarcode(code);
      if (!product || !product.is_active) throw new Error('No active product matches that barcode.');
      addProduct(product);
      setBarcode('');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Barcode could not be matched.', 'error');
    }
  };

  const createSale = async () => {
    if (cart.length === 0 || saving) return;
    const amount = Number(tendered);
    if (!Number.isFinite(amount) || amount < subtotal || (method !== 'Cash' && amount !== subtotal)) {
      showToast(method === 'Cash'
        ? 'Cash received must cover the sale total.'
        : 'For verified UPI or card payments, enter the exact sale total.', 'error');
      return;
    }

    const salePayload = {
      items: cart.map((line) => ({ product_id: line.product.id, quantity: line.quantity }))
        .sort((a, b) => a.product_id.localeCompare(b.product_id)),
      method,
      tendered: amount,
    };
    const idempotencyKey = await getIdempotencyKey('pos', { actor_id: userId, ...salePayload });

    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('create_pos_sale_idempotent', {
        p_items: salePayload.items,
        p_method: method,
        p_tendered: amount,
        p_idempotency_key: idempotencyKey,
      });
      if (error || !data) throw new Error(error?.message || 'Sale could not be completed.');

      const saleResult = data as Omit<Receipt, 'items'> & { items?: Receipt['items'] };
      setReceipt({
        id: saleResult.id,
        order_number: saleResult.order_number,
        total: saleResult.total,
        method: saleResult.method,
        change: saleResult.change,
        items: Array.isArray(saleResult.items) ? saleResult.items : cart.map((line) => ({
          id: line.product.id,
          name: line.product.name,
          quantity: line.quantity,
          price: line.product.price,
        })),
      });
      clearIdempotencyKey('pos');
      setCart([]);
      setTendered('');
      showToast(`Sale ${data.order_number} completed.`);
      await loadProducts();
    } catch (error) {
      // Retain the key in session storage: retrying an identical sale safely
      // replays the original result, including after a page refresh.
      showToast(error instanceof Error ? error.message : 'Sale could not be completed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <style>{`@media print { body * { visibility: hidden !important; } .pos-receipt, .pos-receipt * { visibility: visible !important; } .pos-receipt { position: absolute; inset: 0 auto auto 0; width: 80mm; padding: 8mm; color: #000; background: #fff; } .no-print { display: none !important; } }`}</style>
      <header className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Point of sale</h1>
          <p className="mt-1 text-sm text-gray-500">Scan a barcode, add products, collect payment, and print a receipt.</p>
        </div>
        <button onClick={() => setScannerOpen(true)} className="flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700"><ScanLine className="h-4 w-4" /> Open scanner</button>
      </header>

      <div className="no-print grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(360px,0.8fr)]">
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
          <div className="mb-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products..." className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-green-500" />
            </div>
            <form onSubmit={(event) => { event.preventDefault(); void addBarcode(barcode); }} className="flex gap-2">
              <input autoComplete="off" value={barcode} onChange={(event) => setBarcode(event.target.value)} placeholder="Scan / enter barcode" className="min-w-0 rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <button type="submit" className="rounded-xl border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-700">Add</button>
            </form>
          </div>
          {loading ? <div className="py-12 text-center text-sm text-gray-500">Loading products…</div> : filtered.length === 0 ? <div className="py-12 text-center text-sm text-gray-500">No in-stock products found.</div> : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((product) => (
                <button key={product.id} onClick={() => addProduct(product)} className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-100 p-3 text-left hover:border-green-300 hover:bg-green-50">
                  {product.image ? <img src={product.image} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <div className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-gray-100 text-gray-400"><Plus className="h-5 w-5" /></div>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-gray-900">{product.name}</span>
                    <span className="block text-xs text-gray-500">{formatPrice(product.price)} · {product.stock} in stock</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-bold text-gray-900">Current sale</h2>
            <button disabled={cart.length === 0} onClick={() => setCart([])} className="text-xs font-semibold text-red-600 disabled:opacity-40">Clear</button>
          </div>
          {cart.length === 0 ? <div className="rounded-xl bg-gray-50 py-12 text-center text-sm text-gray-500">Scan or select a product to begin.</div> : (
            <div className="max-h-[45vh] space-y-3 overflow-y-auto">
              {cart.map((line) => (
                <div key={line.product.id} className="flex items-center gap-3 border-b border-gray-100 pb-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-gray-900">{line.product.name}</div>
                    <div className="text-xs text-gray-500">{formatPrice(line.product.price)} each</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button aria-label={`Decrease ${line.product.name}`} onClick={() => adjustQuantity(line.product.id, -1)} className="rounded-lg border border-gray-200 p-1.5"><Minus className="h-3.5 w-3.5" /></button>
                    <span className="w-7 text-center text-sm font-semibold">{line.quantity}</span>
                    <button aria-label={`Increase ${line.product.name}`} onClick={() => adjustQuantity(line.product.id, 1)} className="rounded-lg border border-gray-200 p-1.5"><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                  <span className="w-20 text-right text-sm font-semibold">{formatPrice(line.product.price * line.quantity)}</span>
                  <button aria-label={`Remove ${line.product.name}`} onClick={() => setCart((current) => current.filter((entry) => entry.product.id !== line.product.id))} className="text-gray-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
            <div className="flex justify-between text-sm font-bold text-gray-900"><span>Total</span><span>{formatPrice(subtotal)}</span></div>
            <div className="grid gap-2 sm:grid-cols-2">
              <select value={method} onChange={(event) => { setMethod(event.target.value); setTendered(String(subtotal)); }} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
                <option value="Cash">Cash</option><option value="UPI">UPI (verify received)</option><option value="Card">Card (verify terminal)</option>
              </select>
              <input aria-label="Amount received" type="number" min={subtotal} step="0.01" value={tendered} onChange={(event) => setTendered(event.target.value)} placeholder="Amount received" className="rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            </div>
            {method === 'Cash' && <div className="flex justify-between text-xs text-gray-500"><span>Change due</span><span>{formatPrice(change)}</span></div>}
            <p className="text-xs text-amber-700">UPI/card are recorded only after staff confirms payment was received at the counter. This screen does not charge a payment gateway.</p>
            <button disabled={saving || cart.length === 0} onClick={() => void createSale()} className="w-full rounded-xl bg-green-600 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Completing sale…' : 'Complete sale'}</button>
          </div>
        </section>
      </div>

      {receipt && (
        <section className="pos-receipt mx-auto max-w-sm rounded-2xl bg-white p-6 text-gray-900 shadow-sm ring-1 ring-gray-100">
          <div className="text-center">
            <h2 className="text-lg font-bold">CAKE N GIFTS</h2>
            <p className="mt-1 text-xs">In-store payment receipt</p>
            <p className="mt-3 text-xs">Receipt #{receipt.order_number}</p>
            <p className="text-xs">{new Date().toLocaleString('en-IN')}</p>
          </div>
          <div className="my-4 border-t border-dashed border-gray-400" />
          {receipt.items.map((item) => (
            <div key={item.id} className="flex justify-between gap-2 text-xs">
              <span>{item.name} × {item.quantity}</span><span>{formatPrice(item.price * item.quantity)}</span>
            </div>
          ))}
          <div className="my-4 border-t border-dashed border-gray-400" />
          <div className="flex justify-between text-sm font-bold"><span>Total</span><span>{formatPrice(receipt.total)}</span></div>
          <div className="mt-1 flex justify-between text-xs"><span>Paid by {receipt.method}</span><span>Change {formatPrice(receipt.change)}</span></div>
          <p className="mt-5 text-center text-xs">Thank you for shopping with us.</p>
          <button onClick={() => window.print()} className="no-print mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 py-2 text-sm font-semibold text-gray-700"><Printer className="h-4 w-4" /> Print receipt</button>
        </section>
      )}
      {scannerOpen && <BarcodeScanner onDetected={(code) => { setScannerOpen(false); void addBarcode(code); }} onClose={() => setScannerOpen(false)} />}
    </div>
  );
}
