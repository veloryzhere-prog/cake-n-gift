import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { FileText, Save } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import type { LegalPage } from '@/lib/types';

const PAGE_IDS = [
  { id: 'terms', label: 'Terms & Conditions' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'cookies', label: 'Cookie Policy' },
];

export default function ContentManager() {
  const { showToast } = useStore();
  const [pages, setPages] = useState<Record<string, LegalPage | null>>({});
  const [activePage, setActivePage] = useState('terms');
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const results: Record<string, LegalPage | null> = {};
      for (const p of PAGE_IDS) {
        const { data } = await supabase.from('legal_pages').select('*').eq('id', p.id).maybeSingle();
        results[p.id] = data as LegalPage | null;
      }
      setPages(results);
      const first = results['terms'];
      setContent(first?.content || '');
      setTitle(first?.title || 'Terms & Conditions');
      setLoading(false);
    })();
  }, []);

  const selectPage = (id: string) => {
    setActivePage(id);
    const page = pages[id];
    setContent(page?.content || '');
    setTitle(page?.title || PAGE_IDS.find((p) => p.id === id)?.label || '');
  };

  const save = async () => {
    setSaving(true);
    try {
      await supabase
        .from('legal_pages')
        .upsert({
          id: activePage,
          title,
          content,
          version: String(Date.now()),
          last_updated: new Date().toISOString(),
        });
      showToast(`${title} saved — live on website`);
    } catch {
      showToast('Failed to save content', 'error');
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
          <FileText className="h-5 w-5 text-green-400" /> Content Manager
        </h1>
        <p className="mt-1 text-sm text-gray-500">Edit legal pages, policies, and site content. Changes go live immediately.</p>
      </div>

      {/* Page tabs */}
      <div className="mb-4 flex gap-2">
        {PAGE_IDS.map((p) => (
          <button
            key={p.id}
            onClick={() => selectPage(p.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              activePage === p.id
                ? 'bg-green-500/10 text-green-400'
                : 'bg-gray-800 text-gray-500 hover:text-gray-300'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Editor */}
      <motion.div
        key={activePage}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="rounded-xl border border-gray-800 bg-gray-900/50 p-5"
      >
        <div className="mb-4">
          <label className="mb-1.5 block text-xs font-medium text-gray-400">Page Title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="dev-input"
            placeholder="Page title"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-gray-400">Content (Markdown supported)</label>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={20}
            className="dev-input font-mono text-xs"
            placeholder="Write the page content here..."
          />
        </div>
        <div className="mt-4 flex justify-end">
          <button
            onClick={save}
            disabled={saving}
            className="flex items-center gap-2 rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-green-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save & Publish'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
