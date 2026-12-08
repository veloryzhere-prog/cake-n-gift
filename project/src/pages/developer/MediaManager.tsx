import { useEffect, useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Image as ImageIcon,
  Upload,
  Search,
  Filter,
  X,
  Save,
  RotateCcw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  FileImage,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useImageSlots, logAudit, type ImageSlot } from '@/lib/useDeveloperCMS';
import { useStore } from '@/store/StoreContext';
import { invalidateImageCache } from '@/lib/useImageSlots';

const SECTION_LABELS: Record<string, string> = {
  homepage: 'Homepage',
  footer: 'Footer',
  authentication: 'Authentication',
  contact: 'Contact',
  about: 'About',
  orders: 'Orders',
  general: 'Other',
};

const SECTION_FILTERS = ['all', 'homepage', 'footer', 'authentication', 'contact', 'about', 'orders', 'general'];

export default function MediaManager() {
  const { slots, loading, updateSlot, restoreSlot } = useImageSlots();
  const { showToast } = useStore();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<ImageSlot | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [altText, setAltText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = slots.filter((s) => {
    if (filter !== 'all' && s.section !== filter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        s.slot_key.toLowerCase().includes(q) ||
        s.alt_text?.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openEditor = (slot: ImageSlot) => {
    setEditing(slot);
    setPreviewUrl(slot.image_url || slot.fallback_url || null);
    setAltText(slot.alt_text || '');
  };

  const handleFile = async (file: File) => {
    if (!editing) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be under 5MB', 'error');
      return;
    }

    // Preview locally
    const reader = new FileReader();
    reader.onload = (e) => setPreviewUrl(e.target?.result as string);
    reader.readAsDataURL(file);

    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${editing.slot_key.toLowerCase()}/${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(path, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage.from('media').getPublicUrl(path);
      const publicUrl = urlData.publicUrl;

      // Store the public URL for saving
      (editing as any)._newUrl = publicUrl;
      (editing as any)._newPath = path;
      (editing as any)._newFile = file;

      showToast('Image uploaded — click Save to publish');
    } catch (err: any) {
      showToast(`Upload failed: ${err.message || 'Unknown error'}`, 'error');
      // Fallback: allow manual URL entry
    }
    setUploading(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const saveImage = async () => {
    if (!editing) return;
    const newUrl = (editing as any)._newUrl || previewUrl;
    const newPath = (editing as any)._newPath || null;
    const newFile = (editing as any)._newFile as File | undefined;

    if (!newUrl || newUrl === editing.image_url) {
      // Just update alt text
      try {
        await updateSlot(editing.id, { alt_text: altText });
        showToast('Alt text updated');
        invalidateImageCache();
        setEditing(null);
      } catch {
        showToast('Failed to save', 'error');
      }
      return;
    }

    try {
      await updateSlot(editing.id, {
        image_url: newUrl,
        previous_url: editing.image_url,
        alt_text: altText,
        storage_path: newPath,
        file_name: newFile?.name || null,
        file_size: newFile?.size || null,
        mime_type: newFile?.type || null,
      });
      showToast(`${editing.slot_key} updated — live on website`);
      invalidateImageCache();
      setEditing(null);
    } catch {
      showToast('Failed to save image', 'error');
    }
  };

  const restoreImage = async (slot: ImageSlot) => {
    if (!slot.previous_url) {
      showToast('No previous image to restore', 'info');
      return;
    }
    try {
      await restoreSlot(slot.id);
      showToast('Previous image restored');
      invalidateImageCache();
    } catch {
      showToast('Failed to restore', 'error');
    }
  };

  const resetToDefault = async (slot: ImageSlot) => {
    if (!slot.fallback_url) {
      showToast('No default image for this slot', 'info');
      return;
    }
    try {
      await updateSlot(slot.id, {
        image_url: slot.fallback_url,
        previous_url: slot.image_url,
      });
      showToast('Reset to default image');
      invalidateImageCache();
    } catch {
      showToast('Failed to reset', 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  const stats = {
    total: slots.length,
    configured: slots.filter((s) => s.image_url).length,
    missing: slots.filter((s) => !s.image_url && !s.fallback_url).length,
    fallback: slots.filter((s) => !s.image_url && s.fallback_url).length,
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <ImageIcon className="h-5 w-5 text-green-400" /> Media Library
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Upload, replace, and manage every image on the website. Changes go live immediately.
        </p>
      </div>

      {/* Stats */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Total Slots" value={stats.total} color="text-white" />
        <StatCard label="Configured" value={stats.configured} color="text-green-400" />
        <StatCard label="Using Fallback" value={stats.fallback} color="text-yellow-400" />
        <StatCard label="Missing" value={stats.missing} color="text-red-400" />
      </div>

      {/* Search + Filter */}
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by slot name, alt text..."
            className="dev-input pl-10"
          />
        </div>
        <div className="flex items-center gap-1">
          <Filter className="h-4 w-4 text-gray-500" />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="dev-select w-auto">
            {SECTION_FILTERS.map((s) => (
              <option key={s} value={s}>
                {s === 'all' ? 'All Sections' : SECTION_LABELS[s] || s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((slot, i) => {
          const displayUrl = slot.image_url || slot.fallback_url;
          const status = slot.image_url ? 'configured' : slot.fallback_url ? 'fallback' : 'missing';
          const statusConfig = {
            configured: { label: 'Configured', color: 'text-green-400', bg: 'bg-green-500/10' },
            fallback: { label: 'Fallback', color: 'text-yellow-400', bg: 'bg-yellow-500/10' },
            missing: { label: 'Missing', color: 'text-red-400', bg: 'bg-red-500/10' },
          };
          const sc = statusConfig[status as keyof typeof statusConfig];

          return (
            <motion.div
              key={slot.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              className="overflow-hidden rounded-xl border border-gray-800 bg-gray-900/50"
            >
              {/* Preview */}
              <div className="relative aspect-video bg-gray-800">
                {displayUrl ? (
                  <img src={displayUrl} alt={slot.alt_text || ''} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <FileImage className="h-8 w-8 text-gray-700" />
                  </div>
                )}
                <div className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${sc.bg} ${sc.color}`}>
                  {sc.label}
                </div>
              </div>

              {/* Info */}
              <div className="p-4">
                <p className="font-mono text-xs font-bold text-white">{slot.slot_key}</p>
                <p className="mt-0.5 text-xs text-gray-500">
                  {SECTION_LABELS[slot.section] || slot.section}
                  {slot.page ? ` · ${slot.page}` : ''}
                </p>

                {slot.updated_at && (
                  <p className="mt-1 text-[10px] text-gray-600">
                    Updated: {new Date(slot.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </p>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    onClick={() => openEditor(slot)}
                    className="flex-1 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-green-700"
                  >
                    {slot.image_url ? 'Replace' : 'Upload'}
                  </button>
                  {slot.previous_url && (
                    <button
                      onClick={() => restoreImage(slot)}
                      className="rounded-lg bg-gray-800 p-1.5 text-gray-400 transition hover:text-white"
                      title="Restore previous"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                  {slot.fallback_url && slot.image_url && (
                    <button
                      onClick={() => resetToDefault(slot)}
                      className="rounded-lg bg-gray-800 p-1.5 text-gray-400 transition hover:text-white"
                      title="Reset to default"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Edit / Upload modal */}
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
                <div>
                  <h3 className="text-lg font-bold text-white">{editing.slot_key}</h3>
                  <p className="text-xs text-gray-500">
                    {SECTION_LABELS[editing.section] || editing.section}
                    {editing.page ? ` · ${editing.page}` : ''}
                  </p>
                </div>
                <button onClick={() => setEditing(null)} className="text-gray-500 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Current/preview */}
              <div className="mb-4 aspect-video overflow-hidden rounded-xl border border-gray-800 bg-gray-800">
                {previewUrl ? (
                  <img src={previewUrl} alt="Preview" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <FileImage className="h-10 w-10 text-gray-700" />
                  </div>
                )}
              </div>

              {/* Upload area */}
              <div
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`mb-4 rounded-xl border-2 border-dashed p-6 text-center transition ${
                  dragOver ? 'border-green-500 bg-green-500/5' : 'border-gray-700'
                }`}
              >
                <Upload className="mx-auto h-6 w-6 text-gray-500" />
                <p className="mt-2 text-xs text-gray-400">
                  Drag image here or{' '}
                  <button
                    onClick={() => fileRef.current?.click()}
                    className="text-green-400 underline"
                  >
                    browse files
                  </button>
                </p>
                <p className="mt-1 text-[10px] text-gray-600">JPG, PNG, WebP — max 5MB</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFile(file);
                  }}
                />
              </div>

              {/* Alt text */}
              <div className="mb-4">
                <label className="mb-1.5 block text-xs font-medium text-gray-400">Alt Text</label>
                <input
                  value={altText}
                  onChange={(e) => setAltText(e.target.value)}
                  placeholder="Describe this image for accessibility"
                  className="dev-input"
                />
              </div>

              {/* File info */}
              {editing.file_name && (
                <div className="mb-4 rounded-lg bg-gray-800/50 p-3 text-xs text-gray-400">
                  <p>Current file: {editing.file_name}</p>
                  {editing.file_size && <p>Size: {(editing.file_size / 1024).toFixed(0)} KB</p>}
                  {editing.mime_type && <p>Type: {editing.mime_type}</p>}
                </div>
              )}

              {uploading && (
                <div className="mb-4 flex items-center justify-center gap-2 text-sm text-gray-400">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-gray-600 border-t-green-500" />
                  Uploading...
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={() => setEditing(null)}
                  className="flex-1 rounded-xl border border-gray-700 py-2.5 text-sm font-semibold text-gray-400 hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  onClick={saveImage}
                  disabled={uploading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-green-600 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" /> Save & Publish
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-xl border border-gray-800 bg-gray-900/50 p-4">
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
      <p className="mt-0.5 text-xs text-gray-500">{label}</p>
    </div>
  );
}
