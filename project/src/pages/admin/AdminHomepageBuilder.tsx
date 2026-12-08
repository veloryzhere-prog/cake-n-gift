import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown, ArrowRight, ArrowUp, Check, CircleHelp,
  Clock3, Cloud, Eye, EyeOff, FileClock, Image as ImageIcon, Layers3,
  LoaderCircle, Monitor, MoreHorizontal, Pencil, Plus, Redo2, RotateCcw,
  Save, Send, Smartphone, Sparkles, Tablet, Trash2, Undo2, WandSparkles,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useHomepageSections, type HomepageSection } from '@/lib/useDeveloperCMS';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';

type DraftSection = HomepageSection & { config: Record<string, unknown> };
type CMSVersion = {
  id: string;
  page_id: string;
  version_number: number;
  parent_version_id: string | null;
  status: string;
  content: { schemaVersion?: number; sections?: DraftSection[] };
  change_note: string | null;
  created_at: string;
  published_at: string | null;
};
type Device = 'desktop' | 'tablet' | 'mobile';
type MobilePanel = 'tree' | 'canvas' | 'inspector';
type EditableProperty = 'title' | 'subtitle' | 'description' | 'cta_label' | 'image';
type NewSectionType = 'rich_text' | 'image_text' | 'faq' | 'benefit_strip';

const inputClass = 'mt-1.5 w-full rounded-xl border border-[#e5e8e1] bg-white px-3 py-2.5 text-sm text-[#26372d] outline-none transition placeholder:text-[#a0aaa1] focus:border-[#39734c] focus:ring-4 focus:ring-[#39734c]/10';
const builtinSectionTypes: { type: NewSectionType; name: string; title: string; description: string }[] = [
  { type: 'image_text', name: 'Image & text', title: 'A little more about our store', description: 'A flexible image-led story section.' },
  { type: 'rich_text', name: 'Text content', title: 'A note from Cake n Gifts', description: 'A clean text block for useful store information.' },
  { type: 'benefit_strip', name: 'Service benefits', title: 'The little things that matter', description: 'A compact strip for accurate service benefits.' },
  { type: 'faq', name: 'FAQ highlight', title: 'A few helpful answers', description: 'A simple customer help section.' },
];
const builtinIds = new Set(['hero', 'categories', 'featured_collections', 'bestsellers', 'deals', 'offers', 'shop_all', 'delivery_guide', 'why_us', 'experience', 'reviews', 'contact']);

function cloneSections(value: DraftSection[]) {
  return value.map((section) => ({ ...section, config: { ...(section.config || {}) } }));
}
function snapshot(sections: DraftSection[]) {
  return JSON.stringify({ schemaVersion: 1, sections });
}
function normalizeSection(section: Partial<DraftSection>, index: number): DraftSection {
  return {
    id: section.id || `custom_${Date.now()}_${index}`,
    name: section.name || 'New section',
    type: section.type || 'rich_text',
    title: section.title ?? 'A note from Cake n Gifts',
    subtitle: section.subtitle ?? null,
    description: section.description ?? 'Add helpful information for your customers here.',
    cta_label: section.cta_label ?? null,
    cta_url: section.cta_url ?? null,
    image_url: section.image_url ?? null,
    is_enabled: section.is_enabled ?? true,
    sort_order: section.sort_order ?? index + 1,
    config: (section.config || {}) as Record<string, unknown>,
    created_at: section.created_at || new Date().toISOString(),
    updated_at: section.updated_at || new Date().toISOString(),
  };
}
function statusLabel(status: string | null) {
  if (!status) return 'Unsaved draft';
  return status.replaceAll('_', ' ');
}
function safeDestination(value: string) {
  return !value || value.startsWith('/') || /^https:\/\//i.test(value);
}

export default function AdminHomepageBuilder() {
  const { sections, loading, error, refresh } = useHomepageSections();
  const { showToast } = useStore();
  const [draftSections, setDraftSections] = useState<DraftSection[]>([]);
  const [selectedId, setSelectedId] = useState('hero');
  const [device, setDevice] = useState<Device>('desktop');
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('canvas');
  const [focusProperty, setFocusProperty] = useState<EditableProperty | null>(null);
  const [recovery, setRecovery] = useState<{ savedAt: string; sections: DraftSection[] } | null>(null);
  const [pageId, setPageId] = useState<string | null>(null);
  const [pageVersionId, setPageVersionId] = useState<string | null>(null);
  const [versionStatus, setVersionStatus] = useState('');
  const [versions, setVersions] = useState<CMSVersion[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [canPublish, setCanPublish] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingStudio, setLoadingStudio] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaItems, setMediaItems] = useState<{ id: string; slot_key: string; image_url: string | null; alt_text: string | null; section: string }[]>([]);
  const [inspectorTab, setInspectorTab] = useState<'content' | 'design' | 'motion' | 'visibility'>('content');
  const [savedSnapshot, setSavedSnapshot] = useState('');
  const [undoStack, setUndoStack] = useState<DraftSection[][]>([]);
  const [redoStack, setRedoStack] = useState<DraftSection[][]>([]);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);

  const currentSnapshot = useMemo(() => snapshot(draftSections), [draftSections]);
  const isDirty = Boolean(draftSections.length) && currentSnapshot !== savedSnapshot;
  const orderedSections = useMemo(() => [...draftSections].sort((a, b) => a.sort_order - b.sort_order), [draftSections]);
  const selectedSection = draftSections.find((section) => section.id === selectedId) || orderedSections[0] || null;

  const sendPreviewState = useCallback(() => {
    previewFrameRef.current?.contentWindow?.postMessage({
      type: 'tds:studio-preview:update',
      sections: orderedSections,
      selectedId,
      device,
    }, window.location.origin);
  }, [orderedSections, selectedId, device]);

  useEffect(() => {
    sendPreviewState();
  }, [sendPreviewState]);

  useEffect(() => {
    const receivePreviewSelection = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== previewFrameRef.current?.contentWindow || !event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'tds:studio-preview:ready') {
        sendPreviewState();
        return;
      }
      if (event.data.type !== 'tds:studio-preview:selected' || typeof event.data.selectedId !== 'string') return;
      if (!orderedSections.some((section) => section.id === event.data.selectedId)) return;
      setSelectedId(event.data.selectedId);
      setInspectorTab('content');
      setMobilePanel('inspector');
      const allowedFields: EditableProperty[] = ['title', 'subtitle', 'description', 'cta_label', 'image'];
      setFocusProperty(allowedFields.includes(event.data.field) ? event.data.field : null);
    };
    window.addEventListener('message', receivePreviewSelection);
    return () => window.removeEventListener('message', receivePreviewSelection);
  }, [orderedSections, sendPreviewState]);

  const setWithHistory = useCallback((updater: (current: DraftSection[]) => DraftSection[]) => {
    setDraftSections((current) => {
      setUndoStack((stack) => [...stack.slice(-29), cloneSections(current)]);
      setRedoStack([]);
      return updater(current).map((section, index) => ({ ...section, sort_order: index + 1 }));
    });
  }, []);

  const loadVersions = useCallback(async (id: string) => {
    const { data, error: versionError } = await supabase
      .from('cms_page_versions')
      .select('id,page_id,version_number,parent_version_id,status,content,change_note,created_at,published_at')
      .eq('page_id', id)
      .order('version_number', { ascending: false })
      .limit(30);
    if (versionError) throw versionError;
    setVersions((data || []) as CMSVersion[]);
    return (data || []) as CMSVersion[];
  }, []);

  useEffect(() => {
    if (loading) return;
    let alive = true;
    const boot = async () => {
      setLoadingStudio(true);
      setLoadError('');
      try {
        const [{ data: page, error: pageError }, { data: editPermission, error: editPermissionError }, { data: publishPermission, error: permissionError }] = await Promise.all([
          supabase.from('cms_pages').select('id,published_version_id').eq('page_key', 'home').maybeSingle(),
          supabase.rpc('has_permission', { p_permission_key: 'homepage.manage' }),
          supabase.rpc('has_permission', { p_permission_key: 'homepage.publish' }),
        ]);
        if (pageError) throw pageError;
        if (editPermissionError) throw editPermissionError;
        if (permissionError) throw permissionError;
        if (!page?.id) throw new Error('The CMS page registry is missing. Apply the Part 09–10 migration before using Storefront Studio.');
        const pageKey = String(page.id);
        const pageVersions = await loadVersions(pageKey);
        if (!alive) return;
        setPageId(pageKey);
        setCanEdit(Boolean(editPermission));
        setCanPublish(Boolean(publishPermission));

        const currentWork = pageVersions.find((version) => ['draft', 'rejected', 'pending_review', 'approved'].includes(version.status));
        const published = pageVersions.find((version) => version.id === page.published_version_id);
        const seed = currentWork || published;
        const initialSections = seed?.content?.sections?.length
          ? seed.content.sections.map((section, index) => normalizeSection(section, index))
          : [...sections].sort((a, b) => a.sort_order - b.sort_order).map((section, index) => normalizeSection(section, index));
        setDraftSections(initialSections);
        setSelectedId(initialSections.find((section) => section.id === 'hero')?.id || initialSections[0]?.id || '');
        setPageVersionId(currentWork?.id || null);
        setVersionStatus(currentWork?.status || (published ? 'published' : ''));
        setSavedSnapshot(snapshot(initialSections));
        try {
          const recoveryRaw = localStorage.getItem('tds_storefront_studio_recovery');
          if (recoveryRaw) {
            const parsed = JSON.parse(recoveryRaw) as { savedAt?: string; sections?: DraftSection[] };
            if (Array.isArray(parsed.sections) && parsed.sections.length && snapshot(parsed.sections) !== snapshot(initialSections)) {
              setRecovery({ savedAt: parsed.savedAt || '', sections: parsed.sections.map((item, index) => normalizeSection(item, index)) });
            }
          }
        } catch { /* Ignore malformed or unavailable local recovery data. */ }
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'Storefront Studio could not load.';
        if (alive) setLoadError(message);
      } finally {
        if (alive) setLoadingStudio(false);
      }
    };
    void boot();
    return () => { alive = false; };
  }, [loading, sections, loadVersions]);

  useEffect(() => {
    if (!canEdit || !draftSections.length || !isDirty) return;
    try {
      localStorage.setItem('tds_storefront_studio_recovery', JSON.stringify({ savedAt: new Date().toISOString(), sections: draftSections }));
    } catch {
      // Local recovery is optional; a browser with storage disabled can still edit and save.
    }
  }, [canEdit, draftSections, isDirty]);

  useEffect(() => {
    if (!focusProperty || inspectorTab !== 'content' || mobilePanel !== 'inspector') return;
    const target = document.querySelector<HTMLElement>(`[data-storefront-field=\"${focusProperty}\"]`);
    target?.focus();
    setFocusProperty(null);
  }, [focusProperty, inspectorTab, mobilePanel]);

  const updateSelected = (patch: Partial<DraftSection>) => {
    if (!canEdit || !selectedSection) return;
    setWithHistory((current) => current.map((section) => section.id === selectedSection.id ? { ...section, ...patch, updated_at: new Date().toISOString() } : section));
  };

  const updateMotion = (patch: Record<string, unknown>) => {
    if (!selectedSection) return;
    const current = (selectedSection.config.animation && typeof selectedSection.config.animation === 'object'
      ? selectedSection.config.animation : {}) as Record<string, unknown>;
    updateSelected({ config: { ...selectedSection.config, animation: { enabled: true, preset: 'fade-up', duration: 700, delay: 0, easing: 'ease-out', trigger: 'load', repeat: 1, ...current, ...patch } } });
  };

  const moveSection = (id: string, direction: -1 | 1) => {
    if (!canEdit) return;
    const current = [...orderedSections];
    const index = current.findIndex((section) => section.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= current.length) return;
    [current[index], current[target]] = [current[target], current[index]];
    setWithHistory(() => current);
  };

  const addSection = (item: (typeof builtinSectionTypes)[number]) => {
    if (!canEdit) return;
    const next = normalizeSection({
      id: `custom_${item.type}_${Date.now()}`,
      name: item.name,
      type: item.type,
      title: item.title,
      subtitle: item.type === 'image_text' ? 'A short supporting line' : null,
      description: item.description,
      is_enabled: true,
      config: { theme: 'soft', layout: 'standard' },
    }, draftSections.length);
    setWithHistory((current) => [...current, next]);
    setSelectedId(next.id);
    setInspectorTab('content');
    setMobilePanel('inspector');
    setAddMenuOpen(false);
  };

  const saveDraft = async () => {
    if (!canEdit) { showToast('Your account has read-only homepage access.', 'error'); return; }
    if (!pageId || !draftSections.length) return;
    const invalid = draftSections.find((section) =>
      !safeDestination(section.cta_url || '')
      || (section.image_url && !/^https:\/\//i.test(section.image_url) && !section.image_url.startsWith('/'))
    );
    if (invalid) {
      showToast(`Check the image or button destination in “${invalid.name}”.`, 'error');
      setSelectedId(invalid.id);
      setMobilePanel('inspector');
      return;
    }
    const ids = orderedSections.map((section) => section.id);
    if (new Set(ids).size !== ids.length) {
      showToast('Each homepage section must have a unique identifier.', 'error');
      return;
    }
    setSaving(true);
    try {
      const content = { schemaVersion: 1, sections: orderedSections };
      const { data, error: saveError } = await supabase.rpc('save_cms_page_draft', {
        p_page_id: pageId,
        p_version_id: versionStatus === 'draft' ? pageVersionId : null,
        p_content: content,
        p_seo: { title: 'Cake n Gifts | Everyday essentials', description: 'Shop everyday essentials at Cake n Gifts.' },
        p_change_note: changeNote.trim() || null,
      });
      if (saveError) throw saveError;
      const saved = data as { id?: string; status?: string } | null;
      if (!saved?.id) throw new Error('The server did not return the saved revision.');
      setPageVersionId(saved.id);
      setVersionStatus(saved.status || 'draft');
      setSavedSnapshot(snapshot(orderedSections));
      await loadVersions(pageId);
      try { localStorage.removeItem('tds_storefront_studio_recovery'); } catch { /* optional */ }
      showToast('Draft saved securely. Your live homepage is unchanged.');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Draft could not be saved.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const requestReview = async () => {
    if (!canEdit) { showToast('Your account cannot edit homepage content.', 'error'); return; }
    if (!pageVersionId || isDirty) {
      showToast('Save the latest changes before requesting review.', 'error');
      return;
    }
    setSaving(true);
    try {
      const { error: reviewError } = await supabase.rpc('request_cms_page_review', { p_version_id: pageVersionId, p_change_note: changeNote.trim() || null });
      if (reviewError) throw reviewError;
      setVersionStatus('pending_review');
      if (pageId) await loadVersions(pageId);
      showToast('Review requested. The published homepage remains unchanged.');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Review request failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const approveAndPublish = async () => {
    if (!canPublish || !pageId || !pageVersionId || isDirty) return;
    setSaving(true);
    try {
      if (versionStatus === 'pending_review') {
        const { error: approveError } = await supabase.rpc('review_cms_page_version', { p_version_id: pageVersionId, p_decision: 'approved', p_note: 'Approved from Storefront Studio.' });
        if (approveError) throw approveError;
      } else if (versionStatus !== 'approved') {
        throw new Error('Only a revision that is pending review or already approved can be published.');
      }
      const { error: publishError } = await supabase.rpc('publish_cms_page_version', { p_page_id: pageId, p_version_id: pageVersionId });
      if (publishError) throw publishError;
      setVersionStatus('published');
      setPageVersionId(null);
      setSavedSnapshot(currentSnapshot);
      await loadVersions(pageId);
      await refresh();
      showToast('Homepage published successfully. The previous version is retained in history.');
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Homepage could not be published.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openMediaPicker = async () => {
    setMediaOpen(true);
    setMediaLoading(true);
    try {
      const { data, error: mediaError } = await supabase.from('image_slots').select('id,slot_key,image_url,alt_text,section').not('image_url', 'is', null).order('section').limit(60);
      if (mediaError) throw mediaError;
      setMediaItems((data || []) as typeof mediaItems);
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Media library could not be loaded.', 'error');
    } finally {
      setMediaLoading(false);
    }
  };

  const chooseMedia = (asset: (typeof mediaItems)[number]) => {
    if (!selectedSection || !asset.image_url) return;
    updateSelected({ image_url: asset.image_url, config: { ...selectedSection.config, alt_text: asset.alt_text || '' } });
    setMediaOpen(false);
  };

  const restoreVersion = (version: CMSVersion) => {
    if (!canEdit) { showToast('Restoring a version requires homepage.manage.', 'error'); return; }
    const restored = (version.content?.sections || []).map((section, index) => normalizeSection(section, index));
    if (!restored.length) {
      showToast('This historical version has no editable section snapshot.', 'error');
      return;
    }
    setWithHistory(() => restored);
    setSelectedId(restored[0].id);
    setMobilePanel('inspector');
    setPageVersionId(null);
    setVersionStatus('');
    setHistoryOpen(false);
    setChangeNote(`Restore content from version ${version.version_number}`);
    showToast(`Version ${version.version_number} loaded as an editable draft. Save and publish it as a new version.`);
  };

  const undo = () => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) return;
    setRedoStack((stack) => [...stack, cloneSections(draftSections)]);
    setDraftSections(cloneSections(previous));
    setUndoStack((stack) => stack.slice(0, -1));
  };
  const redo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setUndoStack((stack) => [...stack, cloneSections(draftSections)]);
    setDraftSections(cloneSections(next));
    setRedoStack((stack) => stack.slice(0, -1));
  };

  if (loading || loadingStudio) {
    return <div className="space-y-4"><div className="h-12 animate-pulse rounded-2xl bg-white" /><div className="h-[680px] animate-pulse rounded-3xl bg-white" /></div>;
  }

  if (loadError || error) {
    return (
      <div className="mx-auto max-w-4xl rounded-3xl border border-[#eadfd5] bg-white p-8 shadow-sm">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#fff3ec] text-[#bf7043]"><CircleHelp size={22} /></div>
        <h1 className="mt-4 text-2xl font-bold text-[#22372a]">Storefront Studio needs one setup step</h1>
        <p className="mt-2 text-sm leading-6 text-[#748176]">{loadError || error}</p>
        <div className="mt-5 flex flex-wrap gap-2"><button onClick={() => void refresh().catch(() => undefined)} className="rounded-xl bg-[#204d35] px-4 py-2.5 text-sm font-semibold text-white">Try again</button><Link to="/admin/media" className="rounded-xl border border-[#e5e9e2] px-4 py-2.5 text-sm font-semibold text-[#45584a]">Open media library</Link></div>
      </div>
    );
  }

  const deviceWidth = device === 'mobile' ? 'max-w-[390px]' : device === 'tablet' ? 'max-w-[768px]' : 'max-w-none';
  const statusText = isDirty ? 'Unsaved changes' : versionStatus ? statusLabel(versionStatus) : 'Draft workspace';
  const statusColor = isDirty ? 'bg-amber-50 text-amber-800' : versionStatus === 'published' ? 'bg-emerald-50 text-emerald-800' : 'bg-[#eef2ed] text-[#667568]';

  return (
    <div className="-mx-2 overflow-hidden rounded-[26px] border border-[#e5e9e3] bg-[#f2f4f1] shadow-[0_18px_60px_rgba(21,44,28,0.08)] sm:-mx-3">
      <header className="border-b border-[#e8ece6] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-[#183e2b] text-white shadow-sm"><WandSparkles size={19} /></div>
            <div className="min-w-0"><div className="flex items-center gap-2"><h1 className="truncate text-sm font-extrabold tracking-tight text-[#20372a] sm:text-base">Storefront Studio</h1><span className="hidden rounded-full bg-[#f4f5f2] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.12em] text-[#8a958b] sm:inline">Cake n Gifts</span></div><p className="mt-0.5 text-[11px] text-[#879187]">Homepage <span className="px-1 text-[#c1c9c1]">/</span> Visual editor</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold capitalize ${statusColor}`}><span className={`h-1.5 w-1.5 rounded-full ${isDirty ? 'bg-amber-500' : 'bg-emerald-500'}`} />{statusText}</span>
            <button title="Undo" onClick={undo} disabled={!canEdit || !undoStack.length} className="hidden rounded-lg border border-[#e8ece6] p-2 text-[#667568] hover:bg-[#f7f8f5] disabled:opacity-30 sm:inline-flex"><Undo2 size={15} /></button>
            <button title="Redo" onClick={redo} disabled={!canEdit || !redoStack.length} className="hidden rounded-lg border border-[#e8ece6] p-2 text-[#667568] hover:bg-[#f7f8f5] disabled:opacity-30 sm:inline-flex"><Redo2 size={15} /></button>
            <button onClick={() => setHistoryOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8ece6] px-2.5 py-2 text-[11px] font-semibold text-[#56675a] hover:bg-[#f7f8f5]"><Clock3 size={14} /><span className="hidden sm:inline">History</span></button>
            <Link to="/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8ece6] px-2.5 py-2 text-[11px] font-semibold text-[#56675a] hover:bg-[#f7f8f5]"><Eye size={14} /><span className="hidden sm:inline">Live site</span></Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#f0f2ef] px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-1 rounded-xl bg-[#f3f5f2] p-1">
            <DeviceButton active={device === 'desktop'} label="Desktop" icon={<Monitor size={14} />} onClick={() => setDevice('desktop')} />
            <DeviceButton active={device === 'tablet'} label="Tablet" icon={<Tablet size={14} />} onClick={() => setDevice('tablet')} />
            <DeviceButton active={device === 'mobile'} label="Mobile" icon={<Smartphone size={14} />} onClick={() => setDevice('mobile')} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setHistoryOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-semibold text-[#6e7b70] hover:bg-[#f5f7f3]"><FileClock size={14} /> Versions</button>
            {canEdit && <button onClick={() => void saveDraft()} disabled={saving || !isDirty} className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe6df] bg-white px-3.5 py-2 text-[11px] font-bold text-[#385342] shadow-sm transition hover:border-[#aec2b1] disabled:cursor-not-allowed disabled:opacity-45">{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />} Save draft</button>}
            {canPublish && ['pending_review','approved'].includes(versionStatus) ? (
              <button onClick={() => void approveAndPublish()} disabled={saving || isDirty} className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d5639] px-3.5 py-2 text-[11px] font-bold text-white shadow-sm transition hover:bg-[#17452f] disabled:opacity-45">{saving ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />} {versionStatus === 'approved' ? 'Publish approved' : 'Approve & publish'}</button>
            ) : canEdit && (versionStatus === 'draft' || !versionStatus || versionStatus === 'rejected') ? (
              <button onClick={() => void requestReview()} disabled={saving || isDirty || !pageVersionId} className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d5639] px-3.5 py-2 text-[11px] font-bold text-white shadow-sm transition hover:bg-[#17452f] disabled:opacity-45"><Send size={14} /> Request review</button>
            ) : !canEdit && !canPublish ? (
              <span className="rounded-xl bg-[#f3f5f2] px-3.5 py-2 text-[10px] font-semibold text-[#758176]">Read-only</span>
            ) : (
              <span className="hidden rounded-xl bg-[#f3f5f2] px-3.5 py-2 text-[10px] font-semibold capitalize text-[#758176] sm:inline">{statusLabel(versionStatus || 'not saved')}</span>
            )}
            {!canEdit && !canPublish && <span className="rounded-xl bg-[#f3f5f2] px-3.5 py-2 text-[10px] font-semibold text-[#758176]">Read-only</span>}
          </div>
        </div>
      </header>

      {recovery && canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 bg-[#fffaf0] px-4 py-3 sm:px-5">
          <div><p className="text-[11px] font-extrabold text-[#765a2c]">Unpublished edits were recovered</p><p className="mt-0.5 text-[10px] text-[#9a805b]">A previous editing session left local changes on this device. Restore them into the draft workspace?</p></div>
          <div className="flex gap-2"><button type="button" onClick={() => { setWithHistory(() => recovery.sections); setSelectedId(recovery.sections[0]?.id || ''); setMobilePanel('canvas'); setRecovery(null); }} className="rounded-lg bg-[#765a2c] px-3 py-2 text-[10px] font-bold text-white">Restore edits</button><button type="button" onClick={() => { setRecovery(null); try { localStorage.removeItem('tds_storefront_studio_recovery'); } catch { /* optional */ } }} className="rounded-lg border border-[#eadfc9] px-3 py-2 text-[10px] font-bold text-[#8a795e]">Discard</button></div>
        </div>
      )}
      <div className="flex gap-1 border-b border-[#e5e9e3] bg-white p-2 lg:hidden" aria-label="Editor panels">
        {([['tree','Sections'],['canvas','Preview'],['inspector','Edit']] as [MobilePanel,string][]).map(([panel,label]) => (
          <button key={panel} type="button" onClick={() => setMobilePanel(panel)} className={`flex-1 rounded-lg px-3 py-2 text-[11px] font-bold transition ${mobilePanel===panel ? 'bg-[#eaf2e9] text-[#315b3c]' : 'text-[#89958a] hover:bg-[#f7f9f6]'}`}>{label}</button>
        ))}
      </div>
      <div className="grid min-h-[690px] grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)_310px]">
        <aside className={`${mobilePanel === 'tree' ? 'block' : 'hidden'} border-b border-[#e3e8e2] bg-white lg:block lg:border-b-0 lg:border-r`}>
          <div className="flex items-center justify-between px-4 pb-3 pt-4"><div><p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#9aa49b]">Page structure</p><p className="mt-1 text-xs font-bold text-[#34493a]">Homepage sections <span className="ml-1 text-[#9aa49b]">{orderedSections.length}</span></p></div><button disabled={!canEdit} onClick={() => setAddMenuOpen((value) => !value)} className="inline-flex items-center gap-1 rounded-lg bg-[#edf4ed] px-2.5 py-2 text-[10px] font-bold text-[#315c3d] hover:bg-[#e2eee3]"><Plus size={13} /> Add</button></div>
          <AnimatePresence>
            {addMenuOpen && <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} className="mx-3 mb-3 rounded-xl border border-[#e7ebe5] bg-[#fafbf9] p-2 shadow-sm"><p className="px-2 pb-1.5 pt-1 text-[9px] font-bold uppercase tracking-[.12em] text-[#9aa49b]">Add a section</p>{builtinSectionTypes.map((item) => <button key={item.type} disabled={!canEdit} onClick={() => addSection(item)} className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition hover:bg-white"><span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-[#6f8d73]"><Plus size={13} /></span><span><span className="block text-[11px] font-bold text-[#425447]">{item.name}</span><span className="mt-0.5 block text-[10px] leading-4 text-[#99a299]">{item.description}</span></span></button>)}</motion.div>}
          </AnimatePresence>
          <div className="max-h-[560px] space-y-1 overflow-y-auto px-2 pb-4">
            {orderedSections.map((section, index) => <div key={section.id} className={`group rounded-xl border p-2 transition ${selectedId === section.id ? 'border-[#b7cbb9] bg-[#f2f7f1] shadow-[0_4px_12px_rgba(33,73,44,.05)]' : 'border-transparent hover:border-[#edf0eb] hover:bg-[#fafbf9]'}`}>
              <button onClick={() => { setSelectedId(section.id); setInspectorTab('content'); setMobilePanel('inspector'); }} className="flex w-full items-center gap-2.5 text-left"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[10px] font-extrabold ${selectedId === section.id ? 'bg-[#dfece0] text-[#315f3d]' : 'bg-[#f0f2ee] text-[#8a968b]'}`}>{String(index + 1).padStart(2, '0')}</span><span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-bold text-[#445548]">{section.name}</span><span className="mt-0.5 block truncate text-[9px] capitalize text-[#9aa49b]">{section.type.replaceAll('_', ' ')} · {section.is_enabled ? 'Visible' : 'Hidden'}</span></span>{!section.is_enabled && <EyeOff size={13} className="text-[#aeb7ad]" />}</button>
              <div className="mt-2 flex items-center justify-between pl-10"><div className="flex items-center gap-0.5"><TinyAction label={`Move ${section.name} up`} disabled={!canEdit || index === 0} onClick={() => moveSection(section.id, -1)}><ArrowUp size={12} /></TinyAction><TinyAction label={`Move ${section.name} down`} disabled={!canEdit || index === orderedSections.length - 1} onClick={() => moveSection(section.id, 1)}><ArrowDown size={12} /></TinyAction></div><div className="flex items-center gap-0.5"><TinyAction label={section.is_enabled ? 'Hide section' : 'Show section'} disabled={!canEdit} onClick={() => setWithHistory((current) => current.map((item) => item.id === section.id ? { ...item, is_enabled: !item.is_enabled } : item))}>{section.is_enabled ? <Eye size={12} /> : <EyeOff size={12} />}</TinyAction>{!builtinIds.has(section.id) && <TinyAction label="Remove section" disabled={!canEdit} onClick={() => { setWithHistory((current) => current.filter((item) => item.id !== section.id)); if (selectedId === section.id) setSelectedId(orderedSections[0]?.id || ''); }}><Trash2 size={12} /></TinyAction>}</div></div>
            </div>)}
          </div>
          <div className="border-t border-[#edf0eb] px-4 py-3"><div className="flex items-start gap-2"><Cloud size={14} className="mt-0.5 text-[#829184]" /><p className="text-[10px] leading-4 text-[#929d93]">Your edits stay in draft until an authorized publisher releases them.</p></div></div>
        </aside>

        <main className={`${mobilePanel === 'canvas' ? 'block' : 'hidden'} min-w-0 bg-[#eef1ed] p-3 sm:p-5 lg:block`}>
          <div className="mb-3 flex items-center justify-between"><div><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#9aa59b]">Live canvas</p><p className="mt-1 text-[11px] font-semibold text-[#647366]">Click any section to edit it</p></div><span className="rounded-full border border-[#dfe5de] bg-white/80 px-2.5 py-1 text-[9px] font-bold text-[#869287]">{device === 'desktop' ? '100% width' : device === 'tablet' ? '768 px preview' : '390 px preview'}</span></div>
          <div className={`mx-auto min-h-[610px] overflow-hidden rounded-[18px] border border-[#dce2dc] bg-white shadow-[0_12px_35px_rgba(26,46,31,.08)] transition-all duration-300 ${deviceWidth}`}>
            <div className="flex items-center justify-between border-b border-[#edf0ec] bg-white px-3 py-2"><span className="text-[9px] font-bold uppercase tracking-[.14em] text-[#7a897b]">Live storefront rendering · Draft data</span><span className="text-[9px] text-[#9aa59b]">Navigation and product data are real</span></div>
            <iframe
              ref={previewFrameRef}
              title="Cake n Gifts live storefront editor preview"
              src="/studio-preview"
              onLoad={sendPreviewState}
              className="block h-[720px] w-full border-0 bg-white"
              loading="eager"
              referrerPolicy="same-origin"
            />
          </div>
        </main>

        <aside className={`${mobilePanel === 'inspector' ? 'block' : 'hidden'} border-t border-[#e3e8e2] bg-white lg:block lg:border-l lg:border-t-0`}>
          {selectedSection ? <>
            <div className="flex items-start justify-between border-b border-[#edf0ec] px-4 py-4"><div><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#9aa49b]">Edit selection</p><h2 className="mt-1 text-sm font-extrabold text-[#34483a]">{selectedSection.name}</h2><p className="mt-1 text-[10px] capitalize text-[#98a298]">{selectedSection.type.replaceAll('_', ' ')}</p></div><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#f1f5f0] text-[#77917a]"><Pencil size={14} /></span></div>
            <div className="grid grid-cols-4 border-b border-[#edf0ec] px-2 pt-2"><InspectorTab active={inspectorTab === 'content'} onClick={() => setInspectorTab('content')}>Content</InspectorTab><InspectorTab active={inspectorTab === 'design'} onClick={() => setInspectorTab('design')}>Design</InspectorTab><InspectorTab active={inspectorTab === 'motion'} onClick={() => setInspectorTab('motion')}>Motion</InspectorTab><InspectorTab active={inspectorTab === 'visibility'} onClick={() => setInspectorTab('visibility')}>Settings</InspectorTab></div>
            {!canEdit && <div className="mx-4 mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[10px] text-slate-600">Read-only access · You can preview the homepage, but editing and saving require homepage.manage.</div>}
            <fieldset disabled={!canEdit} className="contents">
            <div className="max-h-[570px] space-y-4 overflow-y-auto px-4 py-4">
              {inspectorTab === 'content' && <>
                <InspectorField label="Section name"><input className={inputClass} maxLength={80} value={selectedSection.name} onChange={(event) => updateSelected({ name: event.target.value })} /></InspectorField>
                <InspectorField label="Heading"><input className={inputClass} maxLength={120} data-storefront-field="title" value={selectedSection.title || ''} onChange={(event) => updateSelected({ title: event.target.value })} placeholder="Add a heading" /></InspectorField>
                <InspectorField label="Supporting line"><input className={inputClass} maxLength={220} data-storefront-field="subtitle" value={selectedSection.subtitle || ''} onChange={(event) => updateSelected({ subtitle: event.target.value })} placeholder="Optional short subtitle" /></InspectorField>
                <InspectorField label="Description"><textarea className={`${inputClass} resize-y`} maxLength={1200} rows={4} data-storefront-field="description" value={selectedSection.description || ''} onChange={(event) => updateSelected({ description: event.target.value })} placeholder="Tell customers a little more…" /></InspectorField>
                <div className="rounded-xl border border-[#edf0eb] bg-[#fafbf9] p-3"><div className="mb-2 flex items-center gap-2 text-[10px] font-bold text-[#617262]"><ImageIcon size={13} /> Section image</div>{selectedSection.image_url && <img src={selectedSection.image_url} alt="Selected section preview" className="mb-2 h-28 w-full rounded-lg bg-white object-cover" />}
                  <input data-storefront-field="image" className={inputClass} value={selectedSection.image_url || ''} onChange={(event) => updateSelected({ image_url: event.target.value })} placeholder="https://… or /images/…" />
                  <button type="button" onClick={() => void openMediaPicker()} className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#dfe7df] bg-white px-3 py-2 text-[10px] font-bold text-[#45664d] hover:bg-[#f6faf5]"><ImageIcon size={13} /> Choose from media library</button>
                  <label className="mt-3 block text-[10px] font-bold text-[#607163]">Image alternative text<input className={inputClass} maxLength={180} value={String(selectedSection.config.alt_text || '')} onChange={(event) => updateSelected({ config: { ...selectedSection.config, alt_text: event.target.value } })} placeholder="Describe this image for accessibility" /></label>
                  <div className="mt-2 flex items-center justify-between"><span className="text-[9px] text-[#9ba59c]">HTTPS or an internal asset path</span><Link to="/admin/media" className="text-[10px] font-bold text-[#3b754b] hover:underline">Manage all assets</Link></div></div>
                <div className="grid grid-cols-2 gap-3"><InspectorField label="Button label"><input className={inputClass} maxLength={40} data-storefront-field="cta_label" value={selectedSection.cta_label || ''} onChange={(event) => updateSelected({ cta_label: event.target.value })} placeholder="Shop now" /></InspectorField><InspectorField label="Button link"><input className={inputClass} maxLength={2048} value={selectedSection.cta_url || ''} onChange={(event) => updateSelected({ cta_url: event.target.value })} placeholder="/products" /></InspectorField></div>
              </>}
              {inspectorTab === 'design' && <>
                <InspectorField label="Section appearance"><div className="grid grid-cols-2 gap-2">{(['soft','forest','sand','night'] as const).map((theme) => <button key={theme} onClick={() => updateSelected({ config: { ...selectedSection.config, theme } })} className={`rounded-xl border p-2 text-left ${selectedSection.config.theme === theme ? 'border-[#82a98a] bg-[#f2f8f1]' : 'border-[#e9ede7]'}`}><span className={`mb-2 block h-8 rounded-lg ${theme === 'forest' ? 'bg-[#17402d]' : theme === 'sand' ? 'bg-[#f5ead8]' : theme === 'night' ? 'bg-[#18251f]' : 'bg-[#eef4ea]'}`} /><span className="text-[10px] font-bold capitalize text-[#526355]">{theme}</span></button>)}</div></InspectorField>
                <InspectorField label="Content alignment"><select className={inputClass} value={String(selectedSection.config.align || 'left')} onChange={(event) => updateSelected({ config: { ...selectedSection.config, align: event.target.value } })}><option value="left">Left</option><option value="center">Center</option></select></InspectorField>
                <InspectorField label="Layout"><select className={inputClass} value={String(selectedSection.config.layout || 'standard')} onChange={(event) => updateSelected({ config: { ...selectedSection.config, layout: event.target.value } })}><option value="standard">Standard</option><option value="compact">Compact</option><option value="wide">Wide / spacious</option></select></InspectorField>
                <div className="rounded-xl bg-[#f8faf7] p-3"><p className="text-[10px] font-bold text-[#657567]">Responsive behaviour</p><p className="mt-1 text-[10px] leading-4 text-[#97a198]">The storefront stacks content on small screens. Use the device controls above to check heading wraps and image crops.</p></div>
              </>}
              {inspectorTab === 'motion' && (() => {
                const motionConfig = (selectedSection.config.animation && typeof selectedSection.config.animation === 'object' ? selectedSection.config.animation : {}) as Record<string, unknown>;
                const enabled = motionConfig.enabled !== false && Boolean(motionConfig.preset || motionConfig.enabled);
                const preset = String(motionConfig.preset || 'fade-up');
                const duration = Number(motionConfig.duration ?? 700);
                const delay = Number(motionConfig.delay ?? 0);
                const easing = String(motionConfig.easing || 'ease-out');
                const trigger = String(motionConfig.trigger || 'load');
                const repeat = Number(motionConfig.repeat ?? 1);
                return <div className="space-y-4">
                  <div className="rounded-2xl border border-[#e6ece5] bg-gradient-to-br from-[#f6faf5] to-white p-3">
                    <div className="flex items-center justify-between"><div><p className="text-[11px] font-extrabold text-[#405844]">Motion for this section</p><p className="mt-1 text-[9px] text-[#8b998c]">Saved with the page and used on the live storefront.</p></div><button type="button" aria-pressed={enabled} onClick={() => updateMotion({ enabled: !enabled })} className={`relative h-6 w-11 rounded-full transition ${enabled ? 'bg-[#2e7044]' : 'bg-[#c8d0c8]'}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all ${enabled ? 'left-6' : 'left-1'}`} /></button></div>
                    <div className="mt-3 grid grid-cols-2 gap-2">{[['none','None'],['fade','Fade'],['fade-up','Fade up'],['fade-down','Fade down'],['slide-left','Slide left'],['slide-right','Slide right'],['zoom','Zoom'],['pop','Pop'],['blur','Blur in'],['reveal','Reveal']].map(([value,label]) => <button key={value} type="button" onClick={() => updateMotion({ preset: value, enabled: value !== 'none' })} className={`rounded-xl border px-2.5 py-2 text-left text-[10px] font-bold transition ${preset === value ? 'border-[#85aa8a] bg-[#edf6ed] text-[#315d3b]' : 'border-[#e8ede7] bg-white text-[#657567] hover:border-[#c8d8c8]'}`}>{label}</button>)}</div>
                  </div>
                  <InspectorField label={`Duration · ${duration} ms`}><input type="range" min="150" max="2400" step="50" value={duration} onChange={(event) => updateMotion({ duration: Number(event.target.value) })} className="mt-3 w-full accent-[#39734c]" /></InspectorField>
                  <InspectorField label={`Delay · ${delay} ms`}><input type="range" min="0" max="3000" step="50" value={delay} onChange={(event) => updateMotion({ delay: Number(event.target.value) })} className="mt-3 w-full accent-[#39734c]" /></InspectorField>
                  <div className="grid grid-cols-2 gap-3"><InspectorField label="Easing"><select className={inputClass} value={easing} onChange={(event) => updateMotion({ easing: event.target.value })}><option value="ease">Ease</option><option value="ease-in">Ease in</option><option value="ease-out">Ease out</option><option value="ease-in-out">Ease in-out</option><option value="linear">Linear</option></select></InspectorField><InspectorField label="Trigger"><select className={inputClass} value={trigger} onChange={(event) => updateMotion({ trigger: event.target.value })}><option value="load">On page load</option><option value="scroll">When scrolled into view</option></select></InspectorField></div>
                  <InspectorField label="Repeat"><select className={inputClass} value={String(repeat)} onChange={(event) => updateMotion({ repeat: Number(event.target.value) })}><option value="1">Once</option><option value="2">Twice</option><option value="3">Three times</option><option value="-1">Loop continuously</option></select></InspectorField>
                  <div className="rounded-xl border border-[#e8ede7] p-3"><div className="flex items-center justify-between"><p className="text-[10px] font-extrabold text-[#536756]">Motion sequence</p><span className="text-[9px] text-[#98a398]">Section track</span></div><div className="mt-3 grid grid-cols-[54px_1fr] items-center gap-2"><span className="text-[9px] text-[#89968a]">Start</span><div className="h-2 overflow-hidden rounded-full bg-[#edf1ec]"><div className="h-full rounded-full bg-[#5b9567]" style={{ width: `${Math.min(100, Math.max(8, duration / 24))}%`, marginLeft: `${Math.min(85, delay / 35)}%` }} /></div></div><div className="mt-2 flex justify-between text-[8px] text-[#a0aaa0]"><span>0 ms</span><span>{duration + delay} ms</span><span>3,000 ms</span></div></div>
                  <button type="button" onClick={() => { updateMotion({ enabled: true }); previewFrameRef.current?.contentWindow?.postMessage({ type: 'tds:studio-preview:replay', selectedId: selectedSection.id }, window.location.origin); }} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#214e35] px-3 py-2.5 text-[10px] font-bold text-white hover:bg-[#183e2b]"><WandSparkles size={13} /> Preview animation</button>
                  <p className="text-[9px] leading-4 text-[#99a39a]">Visitors who enable reduced motion will see a calm static version. Scroll trigger starts when this section enters the viewport.</p>
                </div>;
              })()}
              {inspectorTab === 'visibility' && <>
                <div className="flex items-center justify-between rounded-xl border border-[#e9ede7] p-3"><div><p className="text-[11px] font-bold text-[#425547]">Show on storefront</p><p className="mt-1 text-[9px] text-[#99a49a]">Hidden sections remain saved in this draft.</p></div><button onClick={() => updateSelected({ is_enabled: !selectedSection.is_enabled })} className={`relative h-6 w-11 rounded-full transition ${selectedSection.is_enabled ? 'bg-[#2e7044]' : 'bg-[#c8d0c8]'}`} aria-label="Toggle section visibility"><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-all ${selectedSection.is_enabled ? 'left-6' : 'left-1'}`} /></button></div>
                <InspectorField label="Section identifier"><input className={`${inputClass} bg-[#f7f8f6] text-[#89948a]`} readOnly value={selectedSection.id} /></InspectorField>
                <div className="rounded-xl border border-[#f0e7d9] bg-[#fffaf2] p-3"><p className="text-[10px] font-bold text-[#8c7048]">Publishing safety</p><p className="mt-1 text-[10px] leading-4 text-[#a08d6b]">This draft is private. It only affects customers after review and an authorized publish action.</p></div>
              </>}
            </div>
            </fieldset>
          </> : <div className="p-6 text-center text-sm text-[#8f9a8f]">Select a section to edit its settings.</div>}
          <div className="border-t border-[#edf0ec] bg-[#fbfcfa] px-4 py-3"><div className="flex items-center justify-between text-[9px] text-[#9aa49b]"><span>{orderedSections.filter((section) => section.is_enabled).length} visible sections</span><span>{orderedSections.length} total</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e9eee8]"><div className="h-full rounded-full bg-[#63916a] transition-all" style={{ width: `${orderedSections.length ? (orderedSections.filter((section) => section.is_enabled).length / orderedSections.length) * 100 : 0}%` }} /></div></div>
        </aside>
      </div>

      <section className="border-t border-[#e4e9e2] bg-[#fbfcfa] px-4 py-4 sm:px-5" aria-label="Storefront animation timeline">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><div className="flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-[#eaf2e9] text-[#47704e]"><Clock3 size={14} /></span><h2 className="text-xs font-extrabold text-[#405445]">Animation timeline</h2><span className="rounded-full bg-[#eef2ed] px-2 py-0.5 text-[9px] font-bold text-[#7c897d]">Per section</span></div><p className="mt-1 text-[9px] text-[#99a49a]">Select a track to edit its motion settings. Timing is stored in the draft.</p></div>
          <button type="button" disabled={!selectedSection} onClick={() => { setInspectorTab('motion'); setMobilePanel('inspector'); previewFrameRef.current?.contentWindow?.postMessage({ type: 'tds:studio-preview:replay', selectedId }, window.location.origin); }} className="rounded-lg border border-[#dfe8de] bg-white px-3 py-2 text-[10px] font-bold text-[#4a6c50] hover:bg-[#f4f8f3] disabled:opacity-40">Preview selected track</button>
        </div>
        <div className="mt-3 space-y-2">
          {orderedSections.slice(0, 8).map((section, index) => {
            const animation = section.config.animation && typeof section.config.animation === 'object' ? section.config.animation as Record<string, unknown> : {};
            const active = animation.enabled !== false && Boolean(animation.preset || animation.enabled);
            const duration = Math.min(2400, Math.max(150, Number(animation.duration ?? 700)));
            const delay = Math.min(3000, Math.max(0, Number(animation.delay ?? 0)));
            const left = Math.min(82, delay / 36);
            const width = Math.min(100 - left, Math.max(8, duration / 24));
            return <button key={section.id} type="button" onClick={() => { setSelectedId(section.id); setInspectorTab('motion'); setMobilePanel('inspector'); }} className={`grid w-full grid-cols-[minmax(92px,150px)_minmax(0,1fr)_54px] items-center gap-3 rounded-lg px-2 py-1.5 text-left transition ${selectedId === section.id ? 'bg-[#edf5ec]' : 'hover:bg-white'}`}><span className="flex min-w-0 items-center gap-2"><span className="text-[8px] font-bold text-[#a0aaa0]">{String(index + 1).padStart(2, '0')}</span><span className="truncate text-[10px] font-bold text-[#56695a]">{section.name}</span></span><span className="relative h-2 overflow-hidden rounded-full bg-[#e9eee8]"><span className={`absolute top-0 h-full rounded-full transition-all ${active ? 'bg-[#5f9567]' : 'bg-[#cbd4cb]'}`} style={{ left: `${left}%`, width: `${active ? width : 5}%` }} /></span><span className="text-right text-[8px] tabular-nums text-[#9aa49b]">{active ? `${duration} ms` : 'Off'}</span></button>;
          })}
          {orderedSections.length > 8 && <p className="pl-2 text-[9px] text-[#9aa49b]">+ {orderedSections.length - 8} more section tracks. Select them from the Layers panel.</p>}
        </div>
      </section>

      <footer className="flex flex-col gap-2 border-t border-[#e5e9e3] bg-white px-4 py-3 text-[10px] text-[#8c988e] sm:flex-row sm:items-center sm:justify-between sm:px-5"><div className="flex items-center gap-2"><Sparkles size={13} className="text-[#9aab85]" /><span>{isDirty ? 'You have unpublished edits.' : 'All edits in this workspace are saved.'}</span>{pageVersionId && <span className="text-[#bbc3ba]">· Revision {versions.find((version) => version.id === pageVersionId)?.version_number || 'draft'}</span>}</div><div className="flex items-center gap-3"><span>Draft changes never update the live site automatically.</span><Link to="/admin/marketing" className="font-bold text-[#48704f] hover:underline">Campaign studio <ArrowRight className="inline" size={11} /></Link></div></footer>

      <AnimatePresence>
        {mediaOpen && <motion.div className="fixed inset-0 z-[110] grid place-items-center bg-[#17251d]/45 p-3 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setMediaOpen(false); }}><motion.div initial={{ opacity: 0, y: 12, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} className="flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#edf0ec] px-5 py-4"><div><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#9aa49b]">Reusable store assets</p><h2 className="mt-1 text-base font-extrabold text-[#34483a]">Choose an image</h2></div><button onClick={() => setMediaOpen(false)} className="rounded-lg p-2 text-[#859286] hover:bg-[#f3f5f2]" aria-label="Close media picker"><X size={17} /></button></div><div className="flex-1 overflow-y-auto p-4">{mediaLoading ? <div className="grid min-h-40 place-items-center text-sm text-[#8c988e]"><LoaderCircle className="animate-spin" /></div> : mediaItems.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{mediaItems.map((asset) => <button key={asset.id} onClick={() => chooseMedia(asset)} className="overflow-hidden rounded-xl border border-[#e7ece6] text-left transition hover:border-[#8bad91] hover:shadow-md"><img src={asset.image_url || ''} alt={asset.alt_text || asset.slot_key} className="h-28 w-full bg-[#f4f6f2] object-cover" /><span className="block truncate px-2.5 pt-2 text-[10px] font-bold text-[#4a5d4d]">{asset.slot_key.replaceAll('_',' ')}</span><span className="block truncate px-2.5 pb-2 text-[9px] text-[#9aa49b]">{asset.alt_text || asset.section}</span></button>)}</div> : <div className="rounded-xl border border-dashed border-[#dce5db] p-8 text-center text-xs text-[#8e9a8f]">No image-slot assets are available yet. Upload an image in the Media Library and assign it to a slot first.</div>}</div><div className="border-t border-[#edf0ec] px-4 py-3 text-right"><Link to="/admin/media" onClick={() => setMediaOpen(false)} className="text-[10px] font-bold text-[#44734d]">Open full Media Library <ArrowRight className="inline" size={11} /></Link></div></motion.div></motion.div>}
      </AnimatePresence>

      <AnimatePresence>
        {historyOpen && <motion.div className="fixed inset-0 z-[100] flex justify-end bg-[#17251d]/35 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setHistoryOpen(false); }}><motion.aside initial={{ x: 30 }} animate={{ x: 0 }} exit={{ x: 30 }} className="flex h-full w-full max-w-[430px] flex-col bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#edf0ec] px-5 py-4"><div><p className="text-[9px] font-extrabold uppercase tracking-[.16em] text-[#9aa49b]">Storefront history</p><h2 className="mt-1 text-lg font-extrabold text-[#34483a]">Page versions</h2></div><button onClick={() => setHistoryOpen(false)} className="rounded-lg p-2 text-[#859286] hover:bg-[#f3f5f2]" aria-label="Close version history"><X size={18} /></button></div><div className="flex-1 space-y-3 overflow-y-auto p-4">{versions.length ? versions.map((version) => <div key={version.id} className="rounded-2xl border border-[#e8ede7] p-4"><div className="flex items-center justify-between gap-2"><div><p className="text-xs font-extrabold text-[#3f5144]">Version {version.version_number}</p><p className="mt-1 text-[10px] text-[#9aa49b]">{new Date(version.created_at).toLocaleString()}</p></div><span className={`rounded-full px-2.5 py-1 text-[9px] font-bold capitalize ${version.status === 'published' ? 'bg-emerald-50 text-emerald-800' : version.status === 'pending_review' ? 'bg-amber-50 text-amber-800' : 'bg-[#f1f3f0] text-[#778377]'}`}>{statusLabel(version.status)}</span></div>{version.change_note && <p className="mt-2 text-[10px] text-[#778478]">{version.change_note}</p>}<div className="mt-3 flex flex-wrap gap-2">{canEdit && <button onClick={() => restoreVersion(version)} className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3e9e2] px-3 py-2 text-[10px] font-bold text-[#4e6653] hover:bg-[#f8faf7]"><RotateCcw size={12} /> Restore as draft</button>}<span className="self-center text-[9px] text-[#a1aaa1]">{version.content?.sections?.length || 0} sections</span></div></div>) : <div className="rounded-2xl border border-dashed border-[#dce4db] p-8 text-center"><FileClock className="mx-auto text-[#a3b0a3]" size={26} /><p className="mt-3 text-sm font-bold text-[#526355]">No saved versions yet</p><p className="mt-1 text-xs text-[#98a398]">Save a draft to start your page history.</p></div>}</div><div className="border-t border-[#edf0ec] p-4"><button onClick={() => setHistoryOpen(false)} className="w-full rounded-xl bg-[#1d5639] py-3 text-xs font-bold text-white">Back to editor</button></div></motion.aside></motion.div>}
      </AnimatePresence>
    </div>
  );
}

function DeviceButton({ active, label, icon, onClick }: { active: boolean; label: string; icon: ReactNode; onClick: () => void }) {
  return <button onClick={onClick} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition ${active ? 'bg-white text-[#385441] shadow-sm' : 'text-[#8c988e] hover:text-[#4d6352]'}`}>{icon}<span className="hidden sm:inline">{label}</span></button>;
}
function TinyAction({ children, label, disabled, onClick }: { children: ReactNode; label: string; disabled?: boolean; onClick: () => void }) {
  return <button aria-label={label} title={label} disabled={disabled} onClick={onClick} className="rounded-md p-1.5 text-[#8c998d] transition hover:bg-white hover:text-[#345c3f] disabled:cursor-not-allowed disabled:opacity-25">{children}</button>;
}
function InspectorField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-[10px] font-bold text-[#607163]">{label}{children}</label>;
}
function InspectorTab({ active, children, onClick }: { active: boolean; children: ReactNode; onClick: () => void }) {
  return <button onClick={onClick} className={`border-b-2 px-2 pb-2 pt-1 text-[10px] font-bold transition ${active ? 'border-[#39734c] text-[#355d40]' : 'border-transparent text-[#9aa49b] hover:text-[#67776a]'}`}>{children}</button>;
}
