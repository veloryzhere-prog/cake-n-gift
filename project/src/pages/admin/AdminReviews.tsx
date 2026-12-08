import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Star } from 'lucide-react';
import type { Review } from '@/lib/types';
import { useStore } from '@/store/StoreContext';

type ReviewWithProduct = Review & { products: { name: string } | null };

export default function AdminReviews() {
  const { showToast } = useStore();
  const [reviews, setReviews] = useState<ReviewWithProduct[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.from('reviews').select('*, products(name)').order('created_at', { ascending: false });
      if (error) showToast(error.message, 'error');
      setReviews((data as unknown as ReviewWithProduct[]) || []);
      setLoading(false);
    })();
  }, [showToast]);

  const del = async (id: string) => {
    if (!confirm('Delete this review?')) return;
    const { error } = await supabase.from('reviews').delete().eq('id', id);
    if (error) { showToast(error.message, 'error'); return; }
    setReviews((prev) => prev.filter((r) => r.id !== id));
    showToast('Review deleted.');
  };

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Reviews</h1>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-gray-100" />)}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
          <Star className="mx-auto h-12 w-12 text-gray-300" />
          <p className="mt-4 text-sm text-gray-400">No reviews yet</p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.map((r) => (
            <div key={r.id} className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-green-100 text-sm font-bold text-green-700">{r.customer_name.charAt(0)}</div>
                  <span className="font-semibold text-gray-900 text-sm">{r.customer_name}</span>
                </div>
                <div className="flex">
                  {Array.from({ length: 5 }).map((_, j) => <Star key={j} className={`h-3.5 w-3.5 ${j < r.rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-200'}`} />)}
                </div>
              </div>
              <p className="mt-2 text-sm text-gray-600">{r.comment}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs text-gray-400">{r.products?.name || 'Unknown product'}</span>
                {r.is_demo && <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] text-gray-500">Demo</span>}
                <button onClick={() => del(r.id)} className="text-xs text-red-400 hover:text-red-600">Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
