import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  GripVertical,
  Eye,
  EyeOff,
  Edit2,
  X,
  Save,
  ArrowUp,
  ArrowDown,
  Layers,
} from 'lucide-react';
import { useHomepageSections, type HomepageSection } from '@/lib/useDeveloperCMS';
import { useStore } from '@/store/StoreContext';

export default function HomepageBuilder() {
  const { sections, loading, updateSection, reorderSections } = useHomepageSections();
  const { showToast } = useStore();
  const [editing, setEditing] = useState<HomepageSection | null>(null);
  const [editForm, setEditForm] = useState<Partial<HomepageSection>>({});
  const [saving, setSaving] = useState(false);

  const move = async (id: string, dir: 'up' | 'down') => {
    const ids = sections.map((s) => s.id);
    const idx = ids.indexOf(id);
    if (dir === 'up' && idx > 0) {
      [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
    } else if (dir === 'down' && idx < ids.length - 1) {
      [ids[idx + 1], ids[idx]] = [ids[idx], ids[idx + 1]];
    }
    await reorderSections(ids);
    showToast('Section order updated');
  };

  const toggleEnabled = async (section: HomepageSection) => {
    try {
      await updateSection(section.id, { is_enabled: !section.is_enabled });
      showToast(`${section.name} ${section.is_enabled ? 'hidden' : 'enabled'}`);
    } catch {
      showToast('Failed to update section', 'error');
    }
  };

  const openEditor = (section: HomepageSection) => {
    setEditing(section);
    setEditForm({
      title: section.title,
      subtitle: section.subtitle,
      description: section.description,
      cta_label: section.cta_label,
      cta_url: section.cta_url,
      image_url: section.image_url,
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await updateSection(editing.id, editForm);
      showToast(`${editing.name} updated — live on homepage`);
      setEditing(null);
    } catch {
      showToast('Failed to save changes', 'error');
    }
    setSaving(false);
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
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <Layers className="h-5 w-5 text-green-400" /> Homepage Builder
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Enable, disable, reorder, and edit homepage sections. Changes go live immediately.
        </p>
      </div>

      {/* Section list */}
      <div className="space-y-2">
        {sections.map((section, index) => (
          <motion.div
            key={section.id}
            layout
            className={`flex items-center gap-3 rounded-xl border p-4 transition ${
              section.is_enabled
                ? 'border-gray-800 bg-gray-900/50'
                : 'border-gray-800/50 bg-gray-900/20 opacity-60'
            }`}
          >
            <div className="flex flex-col gap-0.5">
              <button
                onClick={() => move(section.id, 'up')}
                disabled={index === 0}
                className="rounded p-0.5 text-gray-500 hover:text-white disabled:opacity-20"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <GripVertical className="h-4 w-4 text-gray-700" />
              <button
                onClick={() => move(section.id, 'down')}
                disabled={index === sections.length - 1}
                className="rounded p-0.5 text-gray-500 hover:text-white disabled:opacity-20"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </div>

            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gray-800 text-xs font-bold text-gray-400">
              {section.sort_order}
            </div>

            <div className="flex-1">
              <p className="text-sm font-semibold text-white">{section.name}</p>
              <p className="text-xs text-gray-500">
                {section.type} · {section.is_enabled ? 'Visible' : 'Hidden'}
              </p>
              {section.title && (
                <p className="mt-0.5 text-xs text-gray-600 truncate">Title: "{section.title}"</p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => toggleEnabled(section)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  section.is_enabled
                    ? 'bg-green-500/10 text-green-400 hover:bg-green-500/20'
                    : 'bg-gray-800 text-gray-500 hover:bg-gray-700'
                }`}
              >
                {section.is_enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {section.is_enabled ? 'Visible' : 'Hidden'}
              </button>
              <button
                onClick={() => openEditor(section)}
                className="flex items-center gap-1.5 rounded-lg bg-gray-800 px-3 py-1.5 text-xs font-medium text-gray-300 transition hover:bg-gray-700"
              >
                <Edit2 className="h-3.5 w-3.5" /> Edit
              </button>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Edit modal */}
      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={() => setEditing(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-lg rounded-2xl border border-gray-800 bg-[#111] p-6 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-lg font-bold text-white">Edit: {editing.name}</h3>
                <button onClick={() => setEditing(null)} className="text-gray-500 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
                <Field label="Title">
                  <input
                    value={editForm.title || ''}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                    className="dev-input"
                    placeholder="Section title"
                  />
                </Field>
                <Field label="Subtitle">
                  <input
                    value={editForm.subtitle || ''}
                    onChange={(e) => setEditForm({ ...editForm, subtitle: e.target.value })}
                    className="dev-input"
                    placeholder="Section subtitle"
                  />
                </Field>
                <Field label="Description">
                  <textarea
                    value={editForm.description || ''}
                    onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                    rows={3}
                    className="dev-input"
                    placeholder="Section description"
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="CTA Label">
                    <input
                      value={editForm.cta_label || ''}
                      onChange={(e) => setEditForm({ ...editForm, cta_label: e.target.value })}
                      className="dev-input"
                      placeholder="Shop Now"
                    />
                  </Field>
                  <Field label="CTA URL">
                    <input
                      value={editForm.cta_url || ''}
                      onChange={(e) => setEditForm({ ...editForm, cta_url: e.target.value })}
                      className="dev-input"
                      placeholder="/products"
                    />
                  </Field>
                </div>
                <Field label="Image URL">
                  <input
                    value={editForm.image_url || ''}
                    onChange={(e) => setEditForm({ ...editForm, image_url: e.target.value })}
                    className="dev-input"
                    placeholder="https://..."
                  />
                </Field>
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  onClick={() => setEditing(null)}
                  className="flex-1 rounded-xl border border-gray-700 py-2.5 text-sm font-semibold text-gray-400 hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  onClick={saveEdit}
                  disabled={saving}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save & Publish'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-gray-400">{label}</label>
      {children}
    </div>
  );
}
