import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CheckCircle2, FolderOpen, ImagePlus, Loader2, Pencil, Plus, Search, X } from 'lucide-react';
import type { Category } from '@/lib/types';
import { useStore } from '@/store/StoreContext';
import { getAdminCategories, saveCategory, setCategoryActive } from '@/lib/commerce';

type CategoryFilter = 'all' | 'active' | 'inactive';

export default function AdminCategories() {
  const { showToast } = useStore();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusSavingId, setStatusSavingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CategoryFilter>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState({ name: '', image: '', sort_order: '0', parent_id: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { categories: data } = await getAdminCategories();
      setCategories(data);
      setLoadError('');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load categories.';
      setLoadError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);

  const activeCount = categories.filter((category) => category.is_active).length;
  const inactiveCount = categories.length - activeCount;
  const visibleCategories = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categories
      .filter((category) => statusFilter === 'all'
        || (statusFilter === 'active' && category.is_active)
        || (statusFilter === 'inactive' && !category.is_active))
      .filter((category) => !query || category.name.toLowerCase().includes(query) || category.slug.toLowerCase().includes(query))
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  }, [categories, search, statusFilter]);

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', image: '', sort_order: String((categories.length + 1) * 10), parent_id: '' });
    setShowForm(true);
  };

  const openEdit = (category: Category) => {
    setEditing(category);
    setForm({ name: category.name, image: category.image || '', sort_order: String(category.sort_order ?? 0), parent_id: category.parent_id || '' });
    setShowForm(true);
  };

  const closeForm = () => {
    if (saving) return;
    setShowForm(false);
    setEditing(null);
  };

  const save = async () => {
    const sortOrder = Number(form.sort_order);
    if (!form.name.trim()) {
      showToast('Category name is required.', 'error');
      return;
    }
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000) {
      showToast('Display order must be a whole number between 0 and 100000.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveCategory({
        id: editing?.id,
        name: form.name,
        image: form.image,
        sort_order: sortOrder,
        parent_id: form.parent_id || null,
      });
      showToast(editing ? 'Category updated.' : 'Category created.');
      setShowForm(false);
      setEditing(null);
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to save category.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleCategoryStatus = async (category: Category) => {
    const nextActive = !category.is_active;
    if (!nextActive && !confirm(`Archive “${category.name}”? Existing products will keep their category reference, but this category will no longer be offered for new storefront browsing.`)) return;
    setStatusSavingId(category.id);
    try {
      await setCategoryActive(category.id, nextActive);
      showToast(nextActive ? 'Category restored.' : 'Category archived.');
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not update category status.', 'error');
    } finally {
      setStatusSavingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#899188]">Catalogue management</p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Categories</h1>
          <p className="mt-1 text-sm text-gray-500">Organize the product catalogue and control which categories customers can browse.</p>
        </div>
        <button type="button" onClick={openAdd} className="inline-flex items-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800">
          <Plus className="h-4 w-4" /> Add category
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-gray-100 bg-white p-4">
          <p className="text-xs font-medium text-gray-500">Total categories</p>
          <p className="mt-1 text-2xl font-bold text-gray-900">{categories.length}</p>
          <p className="mt-1 text-xs text-gray-400">Active and archived</p>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4">
          <p className="text-xs font-medium text-gray-500">Active categories</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{activeCount}</p>
          <p className="mt-1 text-xs text-gray-400">Available for storefront browsing</p>
        </div>
        <div className="rounded-2xl border border-gray-100 bg-white p-4">
          <p className="text-xs font-medium text-gray-500">Archived</p>
          <p className="mt-1 text-2xl font-bold text-gray-700">{inactiveCount}</p>
          <p className="mt-1 text-xs text-gray-400">Retained for historical records</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input aria-label="Search categories" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search category name or slug..." className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-4 text-sm outline-none focus:border-green-600" />
        </div>
        <select aria-label="Filter categories" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as CategoryFilter)} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-700 outline-none focus:border-green-600">
          <option value="all">All categories</option>
          <option value="active">Active only</option>
          <option value="inactive">Archived only</option>
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-48 animate-pulse rounded-2xl bg-gray-100" />)}
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-700">
          <p className="font-semibold">Categories could not be loaded</p>
          <p className="mt-1">{loadError}</p>
          <button type="button" onClick={() => void load()} className="mt-3 font-semibold underline">Try again</button>
        </div>
      ) : visibleCategories.length === 0 ? (
        <div className="rounded-2xl border border-gray-100 bg-white px-5 py-16 text-center">
          <FolderOpen className="mx-auto h-9 w-9 text-gray-300" />
          <p className="mt-3 text-sm font-semibold text-gray-800">No matching categories</p>
          <p className="mt-1 text-xs text-gray-500">Try another search or add a new category.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {visibleCategories.map((category) => (
            <article key={category.id} className={`group overflow-hidden rounded-2xl border bg-white transition-shadow hover:shadow-md ${category.is_active ? 'border-gray-100' : 'border-dashed border-gray-300 opacity-80'}`}>
              <div className="relative flex h-32 items-center justify-center bg-[#f5f6f1]">
                {category.image
                  ? <img src={category.image} alt={category.name} loading="lazy" className="h-full w-full object-cover" />
                  : <FolderOpen className="h-9 w-9 text-[#839080]" aria-hidden="true" />}
                <span className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[10px] font-bold ${category.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}`}>
                  {category.is_active ? 'ACTIVE' : 'ARCHIVED'}
                </span>
              </div>
              <div className="p-3">
                <h2 className="truncate text-sm font-semibold text-gray-900">{category.name}</h2>
                <p className="mt-1 truncate text-[11px] text-gray-500">/{category.slug} · Order {category.sort_order}{category.parent_id ? ` · Under ${categories.find((item) => item.id === category.parent_id)?.name || 'parent category'}` : ' · Root category'}</p>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
                  <button type="button" onClick={() => openEdit(category)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900">
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button type="button" disabled={statusSavingId === category.id} onClick={() => void toggleCategoryStatus(category)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50">
                    {statusSavingId === category.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : category.is_active ? <Archive className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    {category.is_active ? 'Archive' : 'Restore'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) closeForm(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="category-form-title" className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-gray-400">Catalogue structure</p>
                <h2 id="category-form-title" className="mt-1 text-lg font-bold text-gray-900">{editing ? 'Edit category' : 'Create category'}</h2>
              </div>
              <button type="button" onClick={closeForm} disabled={saving} aria-label="Close category editor" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-gray-700">Category name</span>
                <input autoFocus value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} maxLength={80} placeholder="e.g. Fresh vegetables" className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-600" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-gray-700">Image URL</span>
                <div className="relative">
                  <ImagePlus className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <input type="url" value={form.image} onChange={(event) => setForm((current) => ({ ...current, image: event.target.value }))} placeholder="https://..." className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-green-600" />
                </div>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-gray-700">Parent category (optional)</span>
                <select value={form.parent_id} onChange={(event) => setForm((current) => ({ ...current, parent_id: event.target.value }))} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-600">
                  <option value="">No parent — top-level category</option>
                  {categories.filter((category) => category.id !== editing?.id && category.is_active).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                <span className="mt-1 block text-[11px] text-gray-500">A category cannot be its own ancestor. The database rejects circular category trees.</span>
              </label>
              <label className="block max-w-40">
                <span className="mb-1.5 block text-xs font-semibold text-gray-700">Display order</span>
                <input type="number" min="0" max="100000" step="1" value={form.sort_order} onChange={(event) => setForm((current) => ({ ...current, sort_order: event.target.value }))} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-600" />
              </label>
              {form.image.trim() && /^https:\/\//i.test(form.image.trim()) && (
                <div className="overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                  <img src={form.image.trim()} alt="Category preview" className="h-36 w-full object-cover" />
                  <p className="px-3 py-2 text-xs text-gray-500">Image preview</p>
                </div>
              )}
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-gray-100 pt-4">
              <button type="button" onClick={closeForm} disabled={saving} className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Cancel</button>
              <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-green-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Create category'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
