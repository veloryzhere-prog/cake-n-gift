import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Plus, Trash2, X } from 'lucide-react';
import type { Offer } from '@/lib/types';
import { useStore } from '@/store/StoreContext';

export default function AdminOffers() {
  const { showToast } = useStore();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', discount: '', badge: '', image: '' });

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('offers').select('*').order('created_at', { ascending: false });
    if (error) showToast(error.message, 'error');
    setOffers(data || []);
    setLoading(false);
  }, [showToast]);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!form.title.trim()) { showToast('Offer title is required.', 'error'); return; }
    const { error } = await supabase.from('offers').insert({
      title: form.title,
      description: form.description || null,
      discount: form.discount || null,
      badge: form.badge || null,
      image: form.image || null,
      is_active: true,
    });
    if (error) { showToast(error.message, 'error'); return; }
    setShowForm(false);
    setForm({ title: '', description: '', discount: '', badge: '', image: '' });
    showToast('Offer created.');
    void load();
  };

  const del = async (id: string) => {
    if (!confirm('Delete this offer?')) return;
    const { error } = await supabase.from('offers').delete().eq('id', id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Offer deleted.');
    void load();
  };

  const toggleActive = async (o: Offer) => {
    const { error } = await supabase.from('offers').update({ is_active: !o.is_active }).eq('id', o.id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast(o.is_active ? 'Offer hidden.' : 'Offer published.');
    void load();
  };

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Offers</h1>
        <button onClick={() => setShowForm(true)} className="flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700">
          <Plus className="h-4 w-4" /> Add Offer
        </button>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-gray-100" />)}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {offers.map((o) => (
            <div key={o.id} className="rounded-2xl bg-gradient-to-br from-green-500 to-green-700 p-5 text-white shadow-lg">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold">{o.badge}</span>
                <button onClick={() => del(o.id)} className="rounded-lg p-1 text-white/70 hover:bg-white/10"><Trash2 className="h-4 w-4" /></button>
              </div>
              <h3 className="mt-3 text-lg font-bold">{o.title}</h3>
              <p className="text-sm text-green-50">{o.description}</p>
              <div className="mt-2 text-xl font-bold">{o.discount}</div>
              <button onClick={() => toggleActive(o)} className={`mt-3 rounded-full px-3 py-1 text-xs font-semibold ${o.is_active ? 'bg-white/20' : 'bg-white/10'}`}>
                {o.is_active ? 'Active' : 'Inactive'}
              </button>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">Add Offer</h2>
              <button onClick={() => setShowForm(false)} className="rounded-lg p-1 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3">
              <input placeholder="Offer Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Discount (e.g. 10% OFF)" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Badge (e.g. Fresh)" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
            </div>
            <button onClick={save} className="mt-4 w-full rounded-xl bg-green-600 py-3 text-sm font-semibold text-white hover:bg-green-700">Add Offer</button>
          </div>
        </div>
      )}
    </div>
  );
}
