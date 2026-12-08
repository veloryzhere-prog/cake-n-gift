import { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import { saveProduct } from '@/lib/commerce';
import { parseProductCsv, productCsvTemplate } from '@/lib/productCsv';
import type { Category, Product } from '@/lib/types';

type Props = {
  categories: Category[];
  existingProducts: Product[];
  onClose: () => void;
  onImported: () => void | Promise<void>;
};

export default function ProductCsvImportDialog({ categories, existingProducts, onClose, onImported }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resultMessages, setResultMessages] = useState<string[]>([]);
  const [fatalError, setFatalError] = useState('');
  const parsed = useMemo(() => text ? parseProductCsv(text, categories, existingProducts) : null, [text, categories, existingProducts]);
  const validRows = parsed?.rows.filter((row) => row.values && row.errors.length === 0) || [];
  const invalidRows = parsed?.rows.filter((row) => row.errors.length > 0) || [];

  const chooseFile = async (file?: File) => {
    if (!file) return;
    setFatalError('');
    setResultMessages([]);
    if (!file.name.toLowerCase().endsWith('.csv') || file.size === 0 || file.size > 2 * 1024 * 1024) {
      setFatalError('Choose a non-empty CSV file no larger than 2 MB.');
      return;
    }
    try {
      const contents = await file.text();
      setFileName(file.name);
      setText(contents);
    } catch {
      setFatalError('The selected file could not be read.');
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([productCsvTemplate()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'daily-shop-product-import-template.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const importValidRows = async () => {
    if (!parsed || !validRows.length || busy) return;
    setBusy(true);
    setProgress(0);
    const messages: string[] = [];
    let completed = 0;
    for (const row of validRows) {
      try {
        const value = row.values!;
        await saveProduct({
          name: value.name,
          brand: value.brand,
          category_id: value.category_id,
          sku: value.sku,
          barcode: value.barcode,
          unit: value.unit,
          price: value.price,
          mrp: value.mrp,
          cost_price: value.cost_price,
          description: value.description,
          image: value.image,
          images: value.image ? [value.image] : [],
          is_bestseller: value.is_bestseller,
          catalogue_status: value.catalogue_status,
          seo_title: value.seo_title,
          seo_description: value.seo_description,
          search_keywords: value.search_keywords,
        });
        messages.push(`Line ${row.line}: imported ${value.name}.`);
      } catch (error) {
        messages.push(`Line ${row.line}: ${error instanceof Error ? error.message : 'Import failed.'}`);
      } finally {
        completed += 1;
        setProgress(completed);
      }
    }
    setResultMessages(messages);
    setBusy(false);
    await onImported();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-3 sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="product-import-title" className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">Catalogue operations</p>
            <h2 id="product-import-title" className="mt-1 text-xl font-bold text-slate-950">Import products from CSV</h2>
            <p className="mt-1 text-sm text-slate-500">Preview first, then create only valid new products. Existing items are never overwritten.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close import dialog" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"><X className="h-5 w-5" /></button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4">
            <div className="flex items-center gap-3"><FileSpreadsheet className="h-8 w-8 text-emerald-700" /><div><p className="font-semibold text-slate-900">Use the import template</p><p className="text-xs text-slate-600">Up to 500 rows · 2 MB maximum · UTF-8 CSV</p></div></div>
            <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"><Download className="h-4 w-4" /> Download template</button>
          </div>

          <div className="rounded-2xl border border-dashed border-slate-300 p-5 text-center">
            <Upload className="mx-auto h-7 w-7 text-slate-400" />
            <p className="mt-2 font-semibold text-slate-900">{fileName || 'Choose a product CSV'}</p>
            <p className="mt-1 text-xs text-slate-500">Stock, on-hand and quantity fields are deliberately excluded. Use Inventory for stock movements.</p>
            <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => void chooseFile(event.target.files?.[0])} />
            <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="mt-3 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">Select CSV file</button>
          </div>

          {fatalError && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{fatalError}</div>}
          {parsed?.fatalError && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{parsed.fatalError}</div>}

          {parsed && !parsed.fatalError && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-100 p-3"><p className="text-xs text-slate-500">Rows found</p><p className="mt-1 text-2xl font-bold text-slate-950">{parsed.rows.length}</p></div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3"><p className="text-xs text-emerald-800">Ready to import</p><p className="mt-1 text-2xl font-bold text-emerald-800">{validRows.length}</p></div>
                <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-3"><p className="text-xs text-rose-800">Needs correction</p><p className="mt-1 text-2xl font-bold text-rose-800">{invalidRows.length}</p></div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[650px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2">Line</th><th className="px-3 py-2">Product</th><th className="px-3 py-2">SKU</th><th className="px-3 py-2">Price / MRP</th><th className="px-3 py-2">Validation</th></tr></thead>
                  <tbody>{parsed.rows.slice(0, 100).map((row) => <tr key={row.line} className="border-t border-slate-100 align-top"><td className="px-3 py-2 tabular-nums text-slate-500">{row.line}</td><td className="px-3 py-2 font-medium text-slate-900">{row.values?.name || '—'}</td><td className="px-3 py-2 text-slate-600">{row.values?.sku || '—'}</td><td className="px-3 py-2 tabular-nums text-slate-600">{row.values ? `${row.values.price.toFixed(2)} / ${row.values.mrp.toFixed(2)}` : '—'}</td><td className="px-3 py-2">{row.errors.length ? <span className="inline-flex gap-1 text-rose-700"><AlertCircle className="h-3.5 w-3.5 shrink-0" />{row.errors.join(' ')}</span> : <span className="inline-flex gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Valid</span>}</td></tr>)}</tbody>
                </table>
                {parsed.rows.length > 100 && <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">Showing first 100 rows. All {parsed.rows.length} rows are validated before import.</p>}
              </div>
            </>
          )}

          {busy && <div className="rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Loader2 className="h-4 w-4 animate-spin" />Importing {progress} of {validRows.length} products…</div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${validRows.length ? (progress / validRows.length) * 100 : 0}%` }} /></div></div>}
          {resultMessages.length > 0 && <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 p-3"><p className="mb-2 text-sm font-semibold text-slate-900">Import results</p>{resultMessages.map((message, index) => <p key={index} className="py-0.5 text-xs text-slate-600">{message}</p>)}</div>}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 sm:px-6">
          <p className="text-xs text-slate-500">Products import as drafts by default unless Status is explicitly set to published.</p>
          <div className="flex gap-2"><button type="button" onClick={onClose} disabled={busy} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{resultMessages.length ? 'Done' : 'Cancel'}</button><button type="button" onClick={() => void importValidRows()} disabled={busy || !validRows.length || Boolean(parsed?.fatalError)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Import {validRows.length} valid products</button></div>
        </footer>
      </section>
    </div>
  );
}
