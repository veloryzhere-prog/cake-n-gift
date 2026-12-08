import { Plus, Trash2 } from 'lucide-react';
import type { ProductVariantInput } from '@/lib/commerce';

function emptyVariant(sortOrder: number): ProductVariantInput {
  return {
    variant_name: '', sku: '', barcode: '', attributes: {}, price_override: '',
    mrp_override: '', unit: '', sort_order: sortOrder, is_active: true,
  };
}

export default function ProductVariantsEditor({
  variants,
  onChange,
  disabled = false,
}: {
  variants: ProductVariantInput[];
  onChange: (variants: ProductVariantInput[]) => void;
  disabled?: boolean;
}) {
  const update = (index: number, patch: Partial<ProductVariantInput>) => {
    onChange(variants.map((variant, itemIndex) => itemIndex === index ? { ...variant, ...patch } : variant));
  };

  return (
    <section className="rounded-2xl border border-slate-200 p-4 sm:col-span-2" aria-labelledby="product-variants-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="product-variants-heading" className="text-sm font-bold text-slate-900">Variants & sellable identifiers</h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500">Define catalogue options such as pack, size or flavour. SKU and barcode values are unique across products and variants.</p>
        </div>
        <button type="button" disabled={disabled || variants.length >= 30} onClick={() => onChange([...variants, emptyVariant(variants.length * 10)])} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Plus className="h-3.5 w-3.5" /> Add variant</button>
      </div>

      {variants.length === 0 ? (
        <div className="mt-3 rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">No variants defined. This product will use its base SKU and barcode.</div>
      ) : (
        <div className="mt-3 space-y-3">
          {variants.map((variant, index) => (
            <div key={variant.id || `new-${index}`} className={`rounded-xl border p-3 ${variant.is_active ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50 opacity-70'}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700">Variant {index + 1}</p>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600"><input type="checkbox" checked={variant.is_active} disabled={disabled} onChange={(event) => update(index, { is_active: event.target.checked })} /> Active</label>
                  <button type="button" aria-label={`Remove variant ${index + 1}`} disabled={disabled} onClick={() => onChange(variants.filter((_, itemIndex) => itemIndex !== index))} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <input aria-label={`Variant ${index + 1} option name`} placeholder="Option name (e.g. 500 g) *" value={variant.variant_name} disabled={disabled} onChange={(event) => update(index, { variant_name: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500" />
                <input aria-label={`Variant ${index + 1} unit`} placeholder="Unit (optional)" value={variant.unit} disabled={disabled} onChange={(event) => update(index, { unit: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500" />
                <input aria-label={`Variant ${index + 1} SKU`} placeholder="Variant SKU" value={variant.sku} disabled={disabled} onChange={(event) => update(index, { sku: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500" />
                <input aria-label={`Variant ${index + 1} barcode`} placeholder="Variant barcode" value={variant.barcode} disabled={disabled} onChange={(event) => update(index, { barcode: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500" />
                <input aria-label={`Variant ${index + 1} price override`} type="number" min="0" step="0.01" placeholder="Price override (reference)" value={variant.price_override} disabled={disabled} onChange={(event) => update(index, { price_override: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500" />
                <input aria-label={`Variant ${index + 1} MRP override`} type="number" min="0" step="0.01" placeholder="MRP override (reference)" value={variant.mrp_override} disabled={disabled} onChange={(event) => update(index, { mrp_override: event.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500" />
                <input aria-label={`Variant ${index + 1} attributes`} placeholder="Attributes: Flavour=Chocolate, Weight=1 kg" value={Object.entries(variant.attributes || {}).map(([key, value]) => `${key}=${value}`).join(', ')} disabled={disabled} onChange={(event) => { const attributes = Object.fromEntries(event.target.value.split(',').map((part) => { const split = part.indexOf('='); return split < 0 ? ['', ''] : [part.slice(0, split).trim(), part.slice(split + 1).trim()]; }).filter(([key, value]) => key && value)); update(index, { attributes }); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-emerald-500 sm:col-span-2" />
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900"><strong>Checkout safety:</strong> these variant prices and identifiers are stored for catalogue administration, but variants are not independently purchasable yet. Variant-level inventory and order-line pricing must be connected in Parts 06–07 before enabling variant selection at checkout.</p>
    </section>
  );
}
