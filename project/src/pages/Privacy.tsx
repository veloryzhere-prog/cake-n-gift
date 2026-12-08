import { useLegalPage } from '@/lib/useStoreConfig';
import { renderMarkdown } from '@/lib/markdown';
import { Shield } from 'lucide-react';

export default function Privacy() {
  const { page, loading } = useLegalPage('privacy');

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="h-64 animate-pulse rounded-2xl bg-gray-100" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50">
          <Shield className="h-5 w-5 text-blue-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Privacy Policy</h1>
      </div>
      <div
        className="prose prose-sm max-w-none rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm"
        dangerouslySetInnerHTML={{
          __html: page ? renderMarkdown(page.content) : '<p class="text-gray-500">Privacy content not available.</p>',
        }}
      />
    </div>
  );
}
