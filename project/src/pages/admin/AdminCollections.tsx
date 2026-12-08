import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, ArrowDown, ArrowUp, ArrowUpRight, Loader2, Pencil, Plus, Search, Sparkles, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { CatalogueStatus, Category, Product, ProductCollection } from '@/lib/types';
import { getAdminCatalog, getAdminCollections, getCollectionProductIds, saveProductCollection } from '@/lib/commerce';
import { useStore } from '@/store/StoreContext';

function slugify(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

type Rule = NonNullable<ProductCollection['rule_definition']>;
type FormState = {
  title: string;
  slug: string;
  description: string;
  image_url: string;
  collection_type: 'manual' | 'rule';
  catalogue_status: CatalogueStatus;
  sort_order: string;
  product_ids: string[];
  rule: Rule;
};

const blankForm: FormState = {
  title: '', slug: '', description: '', image_url: '', collection_type: 'manual',
  catalogue_status: 'draft', sort_order: '0', product_ids: [],
  rule: { in_stock: false, bestseller: false, keywords: [] },
};

export default function AdminCollections() {
  const { showToast } = useStore();
  const [collections, setCollections] = useState<ProductCollection[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductCollection | null>(null);
  const [form, setForm] = useState<FormState>(blankForm);
  const [productSearch, setProductSearch] = useState('');
  const [collectionSearch, setCollectionSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [collectionRows, catalog] = await Promise.all([getAdminCollections(), getAdminCatalog()]);
      setCollections(collectionRows);
      setProducts(catalog.products);
      setCategories(catalog.categories);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not load product collections.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);

  const visibleProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    return products.filter((product) => product.is_active && (!query || [product.name, product.brand, product.sku, product.barcode].some((value) => (value || '').toLowerCase().includes(query))));
  }, [products, productSearch]);

  const visibleCollections = useMemo(() => {
    const query = collectionSearch.trim().toLowerCase();
    return collections.filter((collection) => !query || `${collection.title} ${collection.slug}`.toLowerCase().includes(query));
  }, [collections, collectionSearch]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...blankForm, sort_order: String((collections.length + 1) * 10) });
    setProductSearch('');
    setModalOpen(true);
  };

  const openEdit = async (collection: ProductCollection) => {
    try {
    setEditing(collection);
    setProductSearch('');
    const productIds = collection.collection_type === 'manual' ? await getCollectionProductIds(collection.id) : [];
    setForm({
      title: collection.title,
      slug: collection.slug,
      description: collection.description || '',
      image_url: collection.image_url || '',
      collection_type: collection.collection_type,
      catalogue_status: collection.catalogue_status,
      sort_order: String(collection.sort_order),
      product_ids: productIds,
      rule: {
        category_id: collection.rule_definition?.category_id || '',
        brand: collection.rule_definition?.brand || '',
        min_price: collection.rule_definition?.min_price,
        max_price: collection.rule_definition?.max_price,
        in_stock: Boolean(collection.rule_definition?.in_stock),
        bestseller: Boolean(collection.rule_definition?.bestseller),
        keywords: collection.rule_definition?.keywords || [],
      },
    });
    setModalOpen(true);
    } catch (error) {
      setEditing(null);
      showToast(error instanceof Error ? error.message : 'Could not load this collection.', 'error');
    }
  };

  const save = async () => {
    const order = Number(form.sort_order);
    if (!form.title.trim()) { showToast('Enter a collection title.', 'error'); return; }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim().toLowerCase())) { showToast('Enter a valid URL slug.', 'error'); return; }
    if (!Number.isInteger(order) || order < 0 || order > 100000) { showToast('Sort order must be a whole number from 0 to 100000.', 'error'); return; }
    if (form.image_url.trim()) {
      try { if (new URL(form.image_url).protocol !== 'https:') throw new Error(); }
      catch { showToast('Collection image must be a valid HTTPS URL.', 'error'); return; }
    }
    if (form.collection_type === 'manual' && form.product_ids.length === 0) { showToast('Select at least one product for a manual collection.', 'error'); return; }
    if (form.collection_type === 'rule') {
      if (form.rule.brand && form.rule.brand.trim().length > 120) { showToast('Brand filter must be 120 characters or fewer.', 'error'); return; }
      if (form.rule.min_price !== undefined && (!Number.isFinite(form.rule.min_price) || form.rule.min_price < 0 || form.rule.min_price > 99999999.99)) { showToast('Minimum price must be between 0 and 99,999,999.99.', 'error'); return; }
      if (form.rule.max_price !== undefined && (!Number.isFinite(form.rule.max_price) || form.rule.max_price < 0 || form.rule.max_price > 99999999.99)) { showToast('Maximum price must be between 0 and 99,999,999.99.', 'error'); return; }
      if ((form.rule.keywords || []).length > 20 || (form.rule.keywords || []).some((keyword) => !keyword.trim() || keyword.trim().length > 80)) { showToast('Use up to 20 non-empty keywords, each no longer than 80 characters.', 'error'); return; }
      if (form.rule.min_price !== undefined && form.rule.max_price !== undefined && form.rule.max_price < form.rule.min_price) { showToast('Maximum price must be greater than or equal to minimum price.', 'error'); return; }
    }

    setSaving(true);
    try {
      const payloadRule: Rule = {
        ...(form.rule.category_id ? { category_id: form.rule.category_id } : {}),
        ...(form.rule.brand?.trim() ? { brand: form.rule.brand.trim() } : {}),
        ...(form.rule.min_price !== undefined ? { min_price: Number(form.rule.min_price) } : {}),
        ...(form.rule.max_price !== undefined ? { max_price: Number(form.rule.max_price) } : {}),
        ...(form.rule.in_stock ? { in_stock: true } : {}),
        ...(form.rule.bestseller ? { bestseller: true } : {}),
        ...(form.rule.keywords?.length ? { keywords: form.rule.keywords.map((keyword) => keyword.trim()).filter(Boolean) } : {}),
      };
      await saveProductCollection({
        id: editing?.id,
        title: form.title,
        slug: form.slug || slugify(form.title),
        description: form.description,
        image_url: form.image_url,
        collection_type: form.collection_type,
        rule_definition: payloadRule,
        catalogue_status: form.catalogue_status,
        sort_order: order,
        product_ids: form.product_ids,
      });
      showToast(editing ? 'Collection updated.' : 'Collection created.');
      setModalOpen(false);
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not save collection.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (collection: ProductCollection, status: CatalogueStatus) => {
    try {
      await saveProductCollection({
        id: collection.id, title: collection.title, slug: collection.slug,
        description: collection.description, image_url: collection.image_url || '',
        collection_type: collection.collection_type, rule_definition: collection.rule_definition,
        catalogue_status: status, sort_order: collection.sort_order, product_ids: collection.collection_type === 'manual' ? await getCollectionProductIds(collection.id) : [],
      });
      showToast(status === 'published' ? 'Collection published.' : status === 'archived' ? 'Collection archived.' : 'Collection moved to draft.');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not update collection status.', 'error');
    }
  };

  const moveSelectedProduct = (productId: string, direction: -1 | 1) => {
    setForm((current) => {
      const index = current.product_ids.indexOf(productId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.product_ids.length) return current;
      const product_ids = [...current.product_ids];
      [product_ids[index], product_ids[target]] = [product_ids[target], product_ids[index]];
      return { ...current, product_ids };
    });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">Catalogue & merchandising</p><h1 className="mt-1 text-2xl font-bold text-slate-950">Product collections</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Create curated product shelves or rule-based collections for seasonal browsing and storefront discovery.</p></div>
        <button type="button" onClick={openCreate} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"><Plus className="h-4 w-4" /> Create collection</button>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-100 bg-white p-4"><p className="text-xs text-slate-500">Total collections</p><p className="mt-1 text-2xl font-bold text-slate-950">{collections.length}</p></div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4"><p className="text-xs text-emerald-800">Published</p><p className="mt-1 text-2xl font-bold text-emerald-900">{collections.filter((item) => item.catalogue_status === 'published').length}</p></div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4"><p className="text-xs text-slate-500">Draft / archived</p><p className="mt-1 text-2xl font-bold text-slate-800">{collections.filter((item) => item.catalogue_status !== 'published').length}</p></div>
      </div>

      <div className="relative max-w-lg"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={collectionSearch} onChange={(event) => setCollectionSearch(event.target.value)} placeholder="Search collections..." className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-emerald-500" /></div>

      {loading ? <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-500">Loading collections…</div> : visibleCollections.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center"><Sparkles className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-3 font-semibold text-slate-800">No collections yet</p><p className="mt-1 text-sm text-slate-500">Build your first curated or rule-based collection.</p></div> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visibleCollections.map((collection) => <article key={collection.id} className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
            <div className="relative aspect-[16/7] bg-slate-100">{collection.image_url ? <img src={collection.image_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-slate-300"><Sparkles className="h-9 w-9" /></div>}<span className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${collection.catalogue_status === 'published' ? 'bg-emerald-100 text-emerald-800' : collection.catalogue_status === 'archived' ? 'bg-amber-100 text-amber-800' : 'bg-slate-200 text-slate-700'}`}>{collection.catalogue_status}</span></div>
            <div className="p-4"><div className="flex items-start justify-between gap-3"><div><h2 className="font-bold text-slate-950">{collection.title}</h2><p className="mt-1 text-xs text-slate-500">/{collection.slug} · {collection.collection_type === 'manual' ? 'Curated' : 'Rule-based'}</p></div>{collection.catalogue_status === 'published' && <Link to={`/collections/${collection.slug}`} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={`Open ${collection.title}`}><ArrowUpRight className="h-4 w-4" /></Link>}</div><p className="mt-2 line-clamp-2 min-h-9 text-xs text-slate-500">{collection.description || 'No collection description.'}</p><div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"><button type="button" onClick={() => void openEdit(collection)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-emerald-700"><Pencil className="h-3.5 w-3.5" /> Edit</button><div className="flex items-center gap-2">{collection.catalogue_status !== 'published' && <button type="button" onClick={() => void changeStatus(collection, 'published')} className="text-xs font-semibold text-emerald-700 hover:underline">Publish</button>}{collection.catalogue_status === 'published' && <button type="button" onClick={() => void changeStatus(collection, 'draft')} className="text-xs font-semibold text-slate-600 hover:underline">Unpublish</button>}{collection.catalogue_status !== 'archived' && <button type="button" onClick={() => { if (confirm(`Archive “${collection.title}”?`)) void changeStatus(collection, 'archived'); }} aria-label={`Archive ${collection.title}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-700"><Archive className="h-4 w-4" /></button>}</div></div></div>
          </article>)}
        </div>
      )}

      {modalOpen && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-3 sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}><section role="dialog" aria-modal="true" aria-labelledby="collection-form-title" className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"><header className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">Collection builder</p><h2 id="collection-form-title" className="mt-1 text-lg font-bold text-slate-950">{editing ? 'Edit collection' : 'Create collection'}</h2></div><button type="button" onClick={() => setModalOpen(false)} disabled={saving} aria-label="Close collection editor" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button></header>
        <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Collection title<input value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value, slug: editing ? current.slug : slugify(event.target.value) }))} placeholder="e.g. Breakfast essentials" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500" /></label><label className="text-xs font-semibold text-slate-600">URL slug<input value={form.slug} onChange={(event) => setForm((current) => ({ ...current, slug: slugify(event.target.value) }))} placeholder="breakfast-essentials" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500" /></label><label className="text-xs font-semibold text-slate-600 sm:col-span-2">Description<textarea rows={2} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder="Help customers understand this collection" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500" /></label><label className="text-xs font-semibold text-slate-600 sm:col-span-2">Image URL (HTTPS)<input value={form.image_url} onChange={(event) => setForm((current) => ({ ...current, image_url: event.target.value }))} placeholder="https://..." className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500" /></label><label className="text-xs font-semibold text-slate-600">Collection type<select value={form.collection_type} onChange={(event) => setForm((current) => ({ ...current, collection_type: event.target.value as 'manual' | 'rule' }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500"><option value="manual">Manual curated</option><option value="rule">Rule-based</option></select></label><label className="text-xs font-semibold text-slate-600">Publication<select value={form.catalogue_status} onChange={(event) => setForm((current) => ({ ...current, catalogue_status: event.target.value as CatalogueStatus }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500"><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label></div>
          {form.collection_type === 'manual' ? <section className="rounded-2xl border border-slate-200 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-slate-900">Choose products</h3><p className="mt-1 text-xs text-slate-500">Selected products appear in the order they are selected.</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">{form.product_ids.length} selected</span></div><div className="relative mt-3"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Find products by name, brand or SKU" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500" /></div><div className="mt-3 grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">{visibleProducts.map((product) => <label key={product.id} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-100 p-2.5 hover:bg-slate-50"><input type="checkbox" checked={form.product_ids.includes(product.id)} onChange={(event) => setForm((current) => ({ ...current, product_ids: event.target.checked ? [...current.product_ids, product.id] : current.product_ids.filter((id) => id !== product.id) }))} className="accent-emerald-700" />{product.image && <img src={product.image} alt="" className="h-9 w-9 rounded-lg object-cover" />}<span className="min-w-0"><span className="block truncate text-xs font-semibold text-slate-800">{product.name}</span><span className="block truncate text-[10px] text-slate-500">{product.sku || 'No SKU'}</span></span></label>)}</div>{form.product_ids.length > 0 && <div className="mt-4 border-t border-slate-100 pt-3"><p className="mb-2 text-xs font-semibold text-slate-700">Storefront order — use arrows to rearrange</p><ol className="space-y-1.5">{form.product_ids.map((productId, index) => { const product = products.find((item) => item.id === productId); return <li key={productId} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2"><span className="w-5 text-[10px] font-bold text-slate-400">{index + 1}</span><span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-800">{product?.name || 'Product unavailable'}</span><button type="button" aria-label={`Move ${product?.name || 'product'} up`} disabled={index === 0} onClick={() => moveSelectedProduct(productId, -1)} className="rounded-md p-1 text-slate-500 hover:bg-white disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button><button type="button" aria-label={`Move ${product?.name || 'product'} down`} disabled={index === form.product_ids.length - 1} onClick={() => moveSelectedProduct(productId, 1)} className="rounded-md p-1 text-slate-500 hover:bg-white disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button></li>; })}</ol></div>}</section> : <section className="rounded-2xl border border-slate-200 p-4"><div className="mb-3"><h3 className="text-sm font-bold text-slate-900">Collection rules</h3><p className="mt-1 text-xs text-slate-500">The storefront evaluates these safe, predefined rules against published products.</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Category<select value={form.rule.category_id || ''} onChange={(event) => setForm((current) => ({ ...current, rule: { ...current.rule, category_id: event.target.value || undefined } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal"><option value="">Any category</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="text-xs font-semibold text-slate-600">Brand contains<input value={form.rule.brand || ''} onChange={(event) => setForm((current) => ({ ...current, rule: { ...current.rule, brand: event.target.value || undefined } }))} placeholder="Any brand" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal" /></label><label className="text-xs font-semibold text-slate-600">Minimum price<input type="number" min="0" step="0.01" value={form.rule.min_price ?? ''} onChange={(event) => setForm((current) => ({ ...current, rule: { ...current.rule, min_price: event.target.value === '' ? undefined : Number(event.target.value) } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal" /></label><label className="text-xs font-semibold text-slate-600">Maximum price<input type="number" min="0" step="0.01" value={form.rule.max_price ?? ''} onChange={(event) => setForm((current) => ({ ...current, rule: { ...current.rule, max_price: event.target.value === '' ? undefined : Number(event.target.value) } }))} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal" /></label><label className="text-xs font-semibold text-slate-600 sm:col-span-2">Match any keywords<input value={(form.rule.keywords || []).join(', ')} onChange={(event) => setForm((current) => ({ ...current, rule: { ...current.rule, keywords: event.target.value.split(',').map((keyword) => keyword.trim()).filter(Boolean).slice(0, 20) } }))} placeholder="e.g. breakfast, organic, family pack" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal" /><span className="mt-1 block font-normal text-slate-400">Comma-separated; each keyword can be up to 80 characters.</span></label></div><div className="mt-3 flex flex-wrap gap-4"><label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={Boolean(form.rule.in_stock)} onChange={(event) => setForm((current) => ({ ...current, rule: { ...current.rule, in_stock: event.target.checked } }))} className="accent-emerald-700" /> In stock only</label><label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={Boolean(form.rule.bestseller)} onChange={(event) => setForm((current) => ({ ...current, rule: { ...current.rule, bestseller: event.target.checked } }))} className="accent-emerald-700" /> Bestsellers only</label></div></section>}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4"><p className="text-xs text-slate-500">Published collections are visible at /collections/{form.slug || 'your-slug'}.</p><div className="flex gap-2"><button type="button" onClick={() => setModalOpen(false)} disabled={saving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button><button type="button" onClick={() => void save()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}Save collection</button></div></footer>
      </section></div>}
    </div>
  );
}
