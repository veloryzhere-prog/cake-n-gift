import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  Image as ImageIcon,
  LoaderCircle,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useImageSlots, type ImageSlot } from '@/lib/useDeveloperCMS';
import { useStore } from '@/store/StoreContext';
import { invalidateImageCache } from '@/lib/useImageSlots';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const inputClass = 'mt-1.5 w-full rounded-xl border border-[#e4e7df] bg-white px-3 py-2.5 text-sm text-[#29352b] outline-none transition placeholder:text-[#a4aaa0] focus:border-[#77977b] focus:ring-4 focus:ring-[#77977b]/10';

export default function AdminMediaLibrary() {
  const { slots, loading, error, refresh, updateSlot, restoreSlot } = useImageSlots();
  const { showToast } = useStore();
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [editing, setEditing] = useState<ImageSlot | null>(null);
  const [altText, setAltText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!selectedFile) {
      setFilePreview(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setFilePreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const sections = useMemo(() => [...new Set(slots.map((slot) => slot.section))].sort(), [slots]);
  const filteredSlots = useMemo(() => slots.filter((slot) => {
    if (sectionFilter !== 'all' && slot.section !== sectionFilter) return false;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [slot.slot_key, slot.alt_text, slot.description, slot.page, slot.file_name]
      .some((value) => value?.toLowerCase().includes(query));
  }), [slots, sectionFilter, search]);

  const configuredCount = slots.filter((slot) => Boolean(slot.image_url)).length;
  const missingCount = slots.filter((slot) => !slot.image_url && !slot.fallback_url).length;

  const openEditor = (slot: ImageSlot) => {
    setEditing(slot);
    setAltText(slot.alt_text || '');
    setSelectedFile(null);
    setFormError('');
  };

  const closeEditor = () => {
    if (saving) return;
    setEditing(null);
    setSelectedFile(null);
    setFormError('');
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setFormError('Choose a JPEG, PNG, WebP or AVIF image. SVG and other file types are not accepted.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFormError('The selected image is larger than 5 MB. Optimize it before uploading.');
      return;
    }
    setFormError('');
    setSelectedFile(file);
  };

  const saveAsset = async () => {
    if (!editing) return;
    if (altText.trim().length > 180) {
      setFormError('Alternative text must be 180 characters or fewer.');
      return;
    }

    setSaving(true);
    setFormError('');
    let uploadedPath: string | null = null;
    try {
      let imageUrl = editing.image_url;
      let storagePath = editing.storage_path;
      let fileName = editing.file_name;
      let fileSize = editing.file_size;
      let mimeType = editing.mime_type;

      if (selectedFile) {
        const extensionByType: Record<string, string> = {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'image/avif': 'avif',
        };
        const path = `${editing.slot_key.toLowerCase()}/${crypto.randomUUID()}.${extensionByType[selectedFile.type]}`;
        const { error: uploadError } = await supabase.storage
          .from('media')
          .upload(path, selectedFile, {
            upsert: false,
            contentType: selectedFile.type,
            cacheControl: '31536000',
          });
        if (uploadError) throw uploadError;
        uploadedPath = path;
        const { data: publicUrl } = supabase.storage.from('media').getPublicUrl(path);
        imageUrl = publicUrl.publicUrl;
        storagePath = path;
        fileName = selectedFile.name;
        fileSize = selectedFile.size;
        mimeType = selectedFile.type;
      }

      await updateSlot(editing.id, {
        image_url: imageUrl,
        previous_url: selectedFile ? editing.image_url : editing.previous_url,
        storage_path: storagePath,
        file_name: fileName,
        file_size: fileSize,
        mime_type: mimeType,
        alt_text: altText.trim() || null,
      });
      invalidateImageCache();
      showToast(`${editing.slot_key} saved successfully.`);
      setEditing(null);
      setSelectedFile(null);
    } catch (cause) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage.from('media').remove([uploadedPath]);
        if (cleanupError) console.error('Uploaded asset cleanup failed after metadata save error', cleanupError);
      }
      const message = cause instanceof Error ? cause.message : 'The asset could not be saved.';
      setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  const restoreAsset = async (slot: ImageSlot) => {
    if (!slot.previous_url) return;
    setSaving(true);
    try {
      await restoreSlot(slot.id);
      invalidateImageCache();
      showToast(`${slot.slot_key} restored to its previous image.`);
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'The previous image could not be restored.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#8d968b]"><ImageIcon size={14} /> Brand and media management</div>
          <h1 className="text-2xl font-bold tracking-tight text-[#202820] sm:text-[30px]">Media library</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#7d877d]">Manage the predefined image slots used across the storefront. Replacements are uploaded to the configured media bucket and linked to the selected slot.</p>
        </div>
        <button type="button" onClick={() => void refresh().catch(() => undefined)} className="inline-flex items-center gap-2 self-start rounded-xl border border-[#e4e7df] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#536052] transition hover:bg-[#fafbf8] xl:self-auto">
          <RefreshCw size={14} /> Refresh library
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Image slots" value={slots.length} helper="Configured media locations" icon={<FileImage size={17} />} />
        <SummaryCard label="Configured" value={configuredCount} helper="Slots with a current image" icon={<CheckCircle2 size={17} />} />
        <SummaryCard label="Missing assets" value={missingCount} helper="Slots without image or fallback" icon={<AlertCircle size={17} />} />
      </div>

      {error && <div role="alert" className="rounded-2xl border border-[#efd8d2] bg-[#fff8f5] p-4 text-sm text-[#8f4335]">Media slots could not be loaded: {error}</div>}

      <section className="overflow-hidden rounded-2xl border border-[#e7e8e0] bg-white shadow-[0_8px_28px_rgba(28,43,30,0.035)]">
        <div className="flex flex-col gap-3 border-b border-[#eeeeea] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <h2 className="text-sm font-bold text-[#354136]">Website image slots</h2>
            <p className="mt-0.5 text-xs text-[#929a90]">Search by slot, page, description or uploaded filename.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative block sm:w-64">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9aa296]" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search media slots" className="w-full rounded-xl border border-[#e5e7df] bg-[#fbfbf9] py-2.5 pl-9 pr-3 text-xs outline-none focus:border-[#77977b]" />
            </label>
            <select value={sectionFilter} onChange={(event) => setSectionFilter(event.target.value)} className="rounded-xl border border-[#e5e7df] bg-white px-3 py-2.5 text-xs text-[#536052] outline-none focus:border-[#77977b]">
              <option value="all">All sections</option>
              {sections.map((section) => <option key={section} value={section}>{section}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((item) => <div key={item} className="h-48 animate-pulse rounded-xl bg-[#f1f3ed]" />)}
          </div>
        ) : filteredSlots.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <ImageIcon size={28} className="mx-auto text-[#a4ada1]" />
            <p className="mt-3 text-sm font-semibold text-[#465247]">No matching image slots</p>
            <p className="mt-1 text-xs text-[#929a90]">Try another search or section filter.</p>
          </div>
        ) : (
          <div className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredSlots.map((slot) => (
              <article key={slot.id} className="overflow-hidden rounded-xl border border-[#e9ebe4] bg-white transition hover:border-[#d9dfd4] hover:shadow-[0_10px_28px_rgba(28,43,30,0.06)]">
                <div className="relative flex aspect-[16/9] items-center justify-center overflow-hidden bg-[#f3f4ef]">
                  {(slot.image_url || slot.fallback_url) ? <img src={slot.image_url || slot.fallback_url || ''} alt={slot.alt_text || slot.slot_key} loading="lazy" className="h-full w-full object-cover" /> : <ImageIcon size={28} className="text-[#b7beb3]" />}
                  <span className={`absolute left-3 top-3 rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wide ${slot.image_url ? 'bg-white/90 text-[#4b7551]' : 'bg-[#fff5e7]/95 text-[#9a7542]'}`}>{slot.image_url ? 'Configured' : slot.fallback_url ? 'Using fallback' : 'Missing'}</span>
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-[#354136]">{slot.slot_key}</h3>
                      <p className="mt-0.5 text-[10px] uppercase tracking-wide text-[#a0a79d]">{slot.section}{slot.page ? ` · ${slot.page}` : ''}</p>
                    </div>
                    <span className="shrink-0 rounded-md bg-[#f3f4ef] px-2 py-1 text-[9px] font-semibold text-[#7d877a]">{slot.is_active ? 'Active slot' : 'Inactive slot'}</span>
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-8 text-xs leading-4 text-[#929a90]">{slot.description || slot.alt_text || 'No image description configured.'}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => openEditor(slot)} className="flex-1 rounded-lg bg-[#244d35] px-3 py-2 text-[11px] font-semibold text-white transition hover:bg-[#193d29]">Edit asset</button>
                    {slot.previous_url && <button type="button" onClick={() => void restoreAsset(slot)} disabled={saving} className="rounded-lg border border-[#e5e7df] px-3 py-2 text-[11px] font-semibold text-[#687168] hover:bg-[#f8f9f5] disabled:opacity-50">Restore previous</button>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="rounded-xl border border-[#e9e6d9] bg-[#fbfaf4] p-4">
        <p className="text-xs font-semibold text-[#6f633f]">Asset safety</p>
        <p className="mt-1 text-xs leading-5 text-[#8d8468]">Only JPEG, PNG, WebP and AVIF files up to 5 MB are accepted by this editor. SVG uploads are intentionally blocked. Uploaded assets are kept in the media bucket; replacing an image does not delete the previous file automatically.</p>
      </div>

      <AnimatePresence>
        {editing && (
          <motion.div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#17251d]/40 p-3 backdrop-blur-[2px] sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) closeEditor(); }}>
            <motion.div role="dialog" aria-modal="true" aria-labelledby="media-editor-title" initial={{ opacity: 0, y: 14, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.985 }} className="flex max-h-[90vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-[#e6e8df] bg-white shadow-2xl">
              <div className="flex items-start justify-between border-b border-[#eeeeea] px-5 py-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#9aa296]">Media slot editor</p>
                  <h2 id="media-editor-title" className="mt-1 text-lg font-bold text-[#2e3b30]">{editing.slot_key}</h2>
                  <p className="mt-1 text-xs text-[#929a90]">Replace the image or update its accessibility description.</p>
                </div>
                <button type="button" disabled={saving} onClick={closeEditor} aria-label="Close media editor" className="rounded-lg p-2 text-[#899287] hover:bg-[#f4f5f0] disabled:opacity-40"><X size={18} /></button>
              </div>
              <div className="space-y-4 overflow-y-auto px-5 py-5">
                <div className="overflow-hidden rounded-xl border border-[#e9ebe4] bg-[#f3f4ef]">
                  {(filePreview || editing.image_url || editing.fallback_url) ? <img src={filePreview || editing.image_url || editing.fallback_url || ''} alt={altText || editing.slot_key} className="max-h-64 w-full object-contain" /> : <div className="grid h-40 place-items-center text-[#aab2a7]"><ImageIcon size={30} /></div>}
                </div>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#cfd8ca] bg-[#fafbf8] px-5 py-7 text-center transition hover:border-[#91aa91] hover:bg-[#f6f8f2]">
                  <Upload size={20} className="text-[#6c896e]" />
                  <span className="mt-2 text-xs font-semibold text-[#50654f]">{selectedFile ? 'Choose a different image' : 'Choose replacement image'}</span>
                  <span className="mt-1 text-[10px] text-[#99a194]">JPEG, PNG, WebP or AVIF · Maximum 5 MB</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={handleFileChange} />
                </label>
                {selectedFile && <p className="text-[11px] text-[#75816f]">Selected: {selectedFile.name} · {(selectedFile.size / 1024).toFixed(0)} KB</p>}
                <label className="block text-xs font-semibold text-[#667163">Alternative text
                  <input maxLength={180} value={altText} onChange={(event) => setAltText(event.target.value)} className={inputClass} placeholder="Describe the image for accessibility" />
                </label>
                {formError && <div role="alert" className="rounded-xl border border-[#efd8d2] bg-[#fff8f5] px-3 py-2.5 text-xs text-[#9a4b3d]">{formError}</div>}
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-[#eeeeea] bg-[#fbfbf9] px-5 py-4 sm:flex-row sm:justify-end">
                <button type="button" disabled={saving} onClick={closeEditor} className="rounded-xl border border-[#e4e7df] px-4 py-2.5 text-xs font-semibold text-[#687168] hover:bg-white disabled:opacity-50">Cancel</button>
                <button type="button" disabled={saving} onClick={() => void saveAsset()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#244d35] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#193d29] disabled:cursor-not-allowed disabled:opacity-55">
                  {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Upload size={14} />}
                  {saving ? 'Saving asset…' : 'Save media changes'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SummaryCard({ label, value, helper, icon }: { label: string; value: number; helper: string; icon: ReactNode }) {
  return (
    <div className="rounded-2xl border border-[#e7e8e0] bg-white p-4 shadow-[0_8px_28px_rgba(28,43,30,0.03)]">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-[#889186]">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f0f4ec] text-[#688269]">{icon}</span>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-[#2c382e]">{value}</p>
      <p className="mt-1 text-[11px] text-[#a0a79d]">{helper}</p>
    </div>
  );
}
