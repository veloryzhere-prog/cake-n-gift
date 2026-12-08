import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, UserRound, ChevronLeft, ChevronRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { useStore } from '@/store/StoreContext';

type Customer = { id: string; full_name: string | null; email: string | null; phone: string | null; is_active: boolean; registered_at: string; order_count: number; total_spent: number; last_order_at: string | null };
const pageSize = 25;

export default function AdminCustomers() {
  const [searchParams] = useSearchParams();
  const { showToast } = useStore();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_customer_summaries', { p_limit: pageSize, p_offset: page * pageSize, p_search: query || null });
      if (error) throw error;
      const customerRows = (data ?? []) as Customer[];
      setCustomers(customerRows.map((customer) => ({
          ...customer,
          order_count: Number(customer.order_count),
          total_spent: Number(customer.total_spent),
        })));
      setLoadError('');
    } catch (cause) {
      console.error('Could not load customer summaries', cause);
      setLoadError('Customer data could not be loaded. Check the admin data connection and try again.');
      showToast('Customer data could not be loaded.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, query, showToast]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const nextQuery = searchParams.get('q') || '';
    setSearch(nextQuery); setQuery(nextQuery); setPage(0);
  }, [searchParams]);

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); setPage(0); setQuery(search.trim()); };

  return (
    <div>
      <div className="admin-page-heading-row"><div><p className="ds-eyebrow">Customers & insight</p><h1 className="admin-page-title">Customers</h1><p className="admin-page-description">Registered customer records, spending, and order history summaries.</p></div></div>
      <form onSubmit={submitSearch} className="mb-4 flex gap-2"><div className="relative max-w-md flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, or phone" className="w-full rounded-xl border border-gray-200 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-green-500" /></div><button className="rounded-xl bg-green-600 px-4 text-sm font-semibold text-white hover:bg-green-700">Search</button></form>
      {loading ? <div className="space-y-3">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-16 animate-pulse rounded-xl bg-gray-100" />)}</div> : loadError ? <div role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700"><p>{loadError}</p><button onClick={() => void load()} className="mt-3 font-semibold underline">Try again</button></div> : customers.length === 0 ? <div className="rounded-2xl bg-white py-16 text-center shadow-sm ring-1 ring-gray-100"><UserRound className="mx-auto h-12 w-12 text-gray-300" /><p className="mt-4 text-sm text-gray-400">No customers match this search.</p></div> : <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-gray-100"><table className="w-full text-sm"><thead><tr className="border-b border-gray-100 text-left text-xs font-semibold uppercase text-gray-500"><th className="px-4 py-3">Customer</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Registered</th><th className="px-4 py-3">Orders</th><th className="px-4 py-3">Total spent</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{customers.map((customer) => <tr key={customer.id} className="border-b border-gray-50 hover:bg-gray-50"><td className="px-4 py-3"><p className="font-medium text-gray-800">{customer.full_name || 'Unnamed customer'}</p><p className="font-mono text-xs text-gray-400">{customer.id.slice(0, 8)}…</p></td><td className="px-4 py-3 text-gray-600"><p>{customer.email || '—'}</p><p className="text-xs text-gray-500">{customer.phone || '—'}</p></td><td className="px-4 py-3 text-gray-500">{new Date(customer.registered_at).toLocaleDateString('en-IN')}</td><td className="px-4 py-3 font-medium text-gray-800">{customer.order_count}</td><td className="px-4 py-3 font-bold text-gray-900">{formatPrice(customer.total_spent)}</td><td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${customer.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>{customer.is_active ? 'Active' : 'Inactive'}</span></td></tr>)}</tbody></table></div>}
      <div className="mt-4 flex justify-end gap-2"><button onClick={() => setPage((value) => Math.max(0, value - 1))} disabled={page === 0 || loading} className="rounded-lg border border-gray-200 p-2 text-gray-600 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button><button onClick={() => setPage((value) => value + 1)} disabled={customers.length < pageSize || loading} className="rounded-lg border border-gray-200 p-2 text-gray-600 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button></div>
    </div>
  );
}
