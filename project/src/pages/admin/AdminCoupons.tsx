import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Plus, Trash2, X } from 'lucide-react';
import type { Coupon } from '@/lib/types';
import { useStore } from '@/store/StoreContext';

export default function AdminCoupons() {
  const { showToast } = useStore();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ code: '', discount_type: 'percent', discount_value: '', min_order: '', max_discount: '', expiry: '', usage_limit: '100' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('coupons').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      setCoupons(data || []);
      setLoadError('');
    } catch (cause) {
      console.error('Could not load coupons', cause);
      setLoadError('Coupons could not be loaded. Check the admin data connection and try again.');
      showToast('Coupons could not be loaded.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (saving) return;
    const code = form.code.trim().toUpperCase();
    const discountValue = Number(form.discount_value);
    const minOrder = form.min_order.trim() ? Number(form.min_order) : 0;
    const maxDiscount = form.max_discount.trim() ? Number(form.max_discount) : 0;
    const usageLimit = Number(form.usage_limit);

    if (!/^[A-Z0-9][A-Z0-9_-]{1,63}$/.test(code)) {
      showToast('Use a 2–64 character coupon code with letters, numbers, hyphens, or underscores.', 'error');
      return;
    }
    if (!Number.isFinite(discountValue) || discountValue <= 0 || (form.discount_type === 'percent' && discountValue > 100)) {
      showToast(form.discount_type === 'percent'
        ? 'Enter a percentage discount greater than 0 and no greater than 100.'
        : 'Enter a flat discount greater than 0.', 'error');
      return;
    }
    if (!Number.isFinite(minOrder) || minOrder < 0 || !Number.isFinite(maxDiscount) || maxDiscount < 0) {
      showToast('Minimum order and maximum discount must be zero or greater.', 'error');
      return;
    }
    if (!Number.isInteger(usageLimit) || usageLimit < 1) {
      showToast('Usage limit must be a positive whole number.', 'error');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('coupons').insert({
        code,
        discount_type: form.discount_type,
        discount_value: discountValue,
        min_order: minOrder,
        max_discount: maxDiscount,
        expiry: form.expiry || null,
        usage_limit: usageLimit,
        is_active: true,
      });
      if (error) throw error;
    } catch (cause) {
      console.error('Could not create coupon', cause);
      showToast(cause instanceof Error ? cause.message : 'Coupon could not be created.', 'error');
      return;
    } finally {
      setSaving(false);
    }
    setShowForm(false);
    setForm({ code: '', discount_type: 'percent', discount_value: '', min_order: '', max_discount: '', expiry: '', usage_limit: '100' });
    showToast('Coupon created.');
    void load();
  };

  const del = async (id: string) => {
    if (!confirm('Delete this coupon?')) return;
    const { error } = await supabase.from('coupons').delete().eq('id', id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Coupon deleted.');
    void load();
  };

  const toggleActive = async (c: Coupon) => {
    const { error } = await supabase.from('coupons').update({ is_active: !c.is_active }).eq('id', c.id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast(c.is_active ? 'Coupon deactivated.' : 'Coupon activated.');
    void load();
  };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Coupons</h1>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700">
          <Plus className="h-4 w-4" /> Add Coupon
        </button>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-gray-100" />)}
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">
          <p>{loadError}</p>
          <button onClick={() => void load()} className="mt-3 font-semibold underline">Try again</button>
        </div>
      ) : coupons.length === 0 ? (
        <div className="rounded-2xl bg-white py-16 text-center text-sm text-gray-500 ring-1 ring-gray-100">
          No coupons have been created yet.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {coupons.map((c) => (
            <div key={c.id} className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="rounded-lg bg-gray-900 px-3 py-1 font-mono text-sm font-bold tracking-wider text-white">{c.code}</span>
                <button onClick={() => del(c.id)} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
              </div>
              <div className="mt-3 text-lg font-bold text-gray-900">
                {c.discount_type === 'percent' ? `${c.discount_value}% OFF` : `₹${c.discount_value} OFF`}
              </div>
              <p className="mt-1 text-xs text-gray-500">Min order: ₹{c.min_order} · Max discount: ₹{c.max_discount}</p>
              <p className="text-xs text-gray-500">Used: {c.used_count}/{c.usage_limit} · Expires: {c.expiry || 'N/A'}</p>
              <button onClick={() => toggleActive(c)} className={`mt-3 rounded-full px-3 py-1 text-xs font-semibold ${c.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                {c.is_active ? 'Active' : 'Inactive'}
              </button>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">Add Coupon</h2>
              <button onClick={() => setShowForm(false)} className="rounded-lg p-1 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3">
              <input placeholder="Coupon Code *" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500">
                <option value="percent">Percentage</option>
                <option value="flat">Flat Amount</option>
              </select>
              <input placeholder="Discount Value *" type="number" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Minimum Order" type="number" value={form.min_order} onChange={(e) => setForm({ ...form, min_order: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Max Discount" type="number" value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Expiry Date" type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
            </div>
            <button onClick={save} disabled={saving} className="mt-4 w-full rounded-xl bg-green-600 py-3 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60">{saving ? 'Creating…' : 'Add Coupon'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
