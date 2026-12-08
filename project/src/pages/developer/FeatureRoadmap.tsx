import { motion } from 'framer-motion';
import { Tag, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';

type RoadmapItem = {
  id: string;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  status: 'planned' | 'in_dev' | 'testing' | 'live' | 'disabled';
  notes: string;
  created_at: string;
};

const STATUSES: Record<string, { label: string; color: string }> = {
  planned: { label: 'Planned', color: 'bg-gray-700 text-gray-300' },
  in_dev: { label: 'In Development', color: 'bg-blue-500/10 text-blue-400' },
  testing: { label: 'Testing', color: 'bg-yellow-500/10 text-yellow-400' },
  live: { label: 'Live', color: 'bg-green-500/10 text-green-400' },
  disabled: { label: 'Disabled', color: 'bg-red-500/10 text-red-400' },
};

const PRIORITIES: Record<string, string> = {
  low: 'border-l-gray-600',
  medium: 'border-l-yellow-500',
  high: 'border-l-red-500',
};

export default function FeatureRoadmap() {
  const { showToast } = useStore();
  const [items, setItems] = useState<RoadmapItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', priority: 'medium', status: 'planned', notes: '' });

  useEffect(() => {
    loadItems();
  }, []);

  const loadItems = async () => {
    const { data } = await supabase.from('dev_settings').select('*').eq('category', 'roadmap');
    const parsed: RoadmapItem[] = (data || [])
      .filter((row: any) => row.value_json)
      .map((row: any) => ({ id: row.key, ...row.value_json, created_at: row.updated_at }));
    parsed.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    setItems(parsed);
    setLoading(false);
  };

  const addItem = async () => {
    if (!form.title.trim()) return;
    const id = `roadmap_${Date.now()}`;
    const item = {
      title: form.title.trim(),
      description: form.description.trim(),
      priority: form.priority,
      status: form.status,
      notes: form.notes.trim(),
    };
    await supabase.from('dev_settings').upsert({
      key: id,
      category: 'roadmap',
      value_json: item,
      updated_at: new Date().toISOString(),
    });
    setShowAdd(false);
    setForm({ title: '', description: '', priority: 'medium', status: 'planned', notes: '' });
    showToast('Roadmap item added');
    loadItems();
  };

  const updateStatus = async (id: string, status: string) => {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    const updated: Partial<RoadmapItem> = { ...item, status: status as RoadmapItem['status'] };
    delete updated.id;
    delete updated.created_at;
    await supabase
      .from('dev_settings')
      .update({ value_json: updated, updated_at: new Date().toISOString() })
      .eq('key', id);
    showToast('Status updated');
    loadItems();
  };

  const removeItem = async (id: string) => {
    await supabase.from('dev_settings').delete().eq('key', id);
    showToast('Roadmap item removed');
    loadItems();
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-white">
            <Tag className="h-5 w-5 text-green-400" /> Feature Roadmap
          </h1>
          <p className="mt-1 text-sm text-gray-500">Plan and track future features (development management tool)</p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-2 rounded-lg bg-green-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-green-700"
        >
          <Plus className="h-4 w-4" /> Add Feature
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-gray-800 bg-gray-900/50 py-16 text-center">
          <p className="text-sm text-gray-500">No roadmap items yet.</p>
          <p className="text-xs text-gray-600">Add feature ideas to plan future development.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item, i) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              className={`rounded-lg border border-gray-800 border-l-4 ${PRIORITIES[item.priority]} bg-gray-900/50 p-4`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1">
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  {item.description && <p className="mt-1 text-xs text-gray-400">{item.description}</p>}
                  {item.notes && <p className="mt-1 text-xs text-gray-600">Notes: {item.notes}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={item.status}
                    onChange={(e) => updateStatus(item.id, e.target.value)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${STATUSES[item.status]?.color || 'bg-gray-800'} border-0 outline-none`}
                  >
                    {Object.entries(STATUSES).map(([key, val]) => (
                      <option key={key} value={key} className="bg-gray-900 text-white">{val.label}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => removeItem(item.id)}
                    className="rounded-lg p-1 text-gray-600 transition hover:text-red-400"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setShowAdd(false)}>
          <div className="w-full max-w-md rounded-2xl border border-gray-800 bg-[#111] p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-lg font-bold text-white">Add Roadmap Item</h3>
            <div className="space-y-3">
              <input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Feature name"
                className="dev-input"
              />
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Description"
                rows={2}
                className="dev-input"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  className="dev-select"
                >
                  <option value="low">Low Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="high">High Priority</option>
                </select>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="dev-select"
                >
                  <option value="planned">Planned</option>
                  <option value="in_dev">In Development</option>
                  <option value="testing">Testing</option>
                  <option value="live">Live</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Notes (optional)"
                className="dev-input"
              />
            </div>
            <div className="mt-4 flex gap-3">
              <button onClick={() => setShowAdd(false)} className="flex-1 rounded-xl border border-gray-700 py-2.5 text-sm font-semibold text-gray-400 hover:bg-gray-800">
                Cancel
              </button>
              <button onClick={addItem} className="flex-1 rounded-xl bg-green-600 py-2.5 text-sm font-semibold text-white hover:bg-green-700">
                Add Item
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
