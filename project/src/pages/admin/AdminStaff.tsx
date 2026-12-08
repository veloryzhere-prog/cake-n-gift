import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';

type StaffMember = {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: string;
  is_active: boolean;
  vehicle: string | null;
  created_at: string;
  role_keys?: string[];
};

type StaffRoleFilter = 'all' | 'admin' | 'manager' | 'delivery' | 'staff' | 'billing' | 'developer';
type StatusFilter = 'all' | 'active' | 'inactive';

const PAGE_SIZE = 12;
const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrator',
  manager: 'Manager',
  delivery: 'Delivery partner',
  staff: 'Operations staff',
  billing: 'Billing staff',
  developer: 'Developer',
};

const ROLE_DESCRIPTIONS: Record<string, string> = {
  admin: 'Legacy administrator identity mapped to the protected owner access role.',
  manager: 'Legacy operations manager identity with explicit operational permissions.',
  delivery: 'Delivery portal identity limited to assigned delivery work.',
  staff: 'General operations staff identity; no privileged admin access by default.',
  billing: 'Legacy billing identity mapped to finance permissions.',
  developer: 'Separate developer workspace identity; it does not inherit business-owner privileges.',
};

function csvCell(value: unknown): string {
  let text = value == null ? '' : String(value);
  if (/^[\s\u0000-\u001f]*[=+@\-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(rows: StaffMember[]) {
  const headers = ['Name', 'Email', 'Phone', 'Role', 'Vehicle', 'Status', 'Created'];
  const lines = [headers, ...rows.map((member) => [
    member.full_name,
    member.email,
    member.phone || '',
    ROLE_LABELS[member.role] || member.role,
    member.vehicle || '',
    member.is_active ? 'Active' : 'Inactive',
    member.created_at,
  ])];
  const csv = lines.map((line) => line.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `daily-shop-staff-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function AdminStaff() {
  const { showToast, userId, hasPermission } = useStore();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<StaffRoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    phone: '',
    role: 'delivery',
    vehicle: '',
  });

  const fetchStaff = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    setLoadError('');
    try {
      const { data, error } = await supabase.rpc('admin_list_staff_access');
      if (error) throw error;
      const rows = (data || []) as Array<Omit<StaffMember, 'role'> & { legacy_role: string }>;
      setStaff(rows.map(({ legacy_role, ...member }) => ({ ...member, role: legacy_role })));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Staff could not be loaded.';
      setLoadError(message);
      if (quiet) showToast(message, 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchStaff();
  }, [fetchStaff]);

  const filteredStaff = useMemo(() => {
    const query = search.trim().toLowerCase();
    return staff.filter((member) => {
      const matchesSearch = !query || [member.full_name, member.email, member.phone || '', member.vehicle || '']
        .some((value) => value.toLowerCase().includes(query));
      const matchesRole = roleFilter === 'all' || member.role === roleFilter;
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'active' ? member.is_active : !member.is_active);
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [staff, search, roleFilter, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredStaff.length / PAGE_SIZE));
  const visibleStaff = filteredStaff.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const activeCount = staff.filter((member) => member.is_active).length;
  const inactiveCount = staff.length - activeCount;
  const adminCount = staff.filter((member) => member.role === 'admin' && member.is_active).length;

  useEffect(() => {
    setPage(1);
  }, [search, roleFilter, statusFilter]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Your admin session has expired. Sign in again.');

      const normalizedForm = {
        ...form,
        email: form.email.trim().toLowerCase(),
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        vehicle: form.vehicle.trim(),
      };
      const { data: result, error } = await supabase.functions.invoke('create-staff', {
        headers: { Authorization: `Bearer ${token}` },
        body: normalizedForm,
      });
      if (error || !result?.success) throw new Error(result?.error || error?.message || 'Failed to create staff account.');

      showToast(`${normalizedForm.full_name} added as ${ROLE_LABELS[normalizedForm.role] || normalizedForm.role}`);
      setForm({ email: '', password: '', full_name: '', phone: '', role: 'delivery', vehicle: '' });
      setShowForm(false);
      await fetchStaff(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to create staff account.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (member: StaffMember) => {
    if (member.id === userId) {
      showToast('You cannot deactivate your own signed-in account.', 'error');
      return;
    }
    if (member.role === 'admin') {
      showToast('Administrator accounts are protected from this staff action.', 'error');
      return;
    }
    const nextActive = !member.is_active;
    setUpdatingIds((current) => new Set(current).add(member.id));
    try {
      const { data, error } = await supabase.rpc('admin_set_staff_active', {
        p_staff_id: member.id,
        p_is_active: nextActive,
      });
      if (error) throw error;
      const result = data as { success?: boolean; is_active?: boolean } | null;
      if (!result?.success) throw new Error('Staff status was not changed. Refresh and try again.');
      setStaff((current) => current.map((item) => item.id === member.id ? { ...item, is_active: nextActive } : item));
      showToast(nextActive ? 'Staff account activated' : 'Staff account deactivated');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not update staff status.', 'error');
    } finally {
      setUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(member.id);
        return next;
      });
    }
  };

  const roleBadge = (role: string) => {
    const styles: Record<string, string> = {
      admin: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
      manager: 'bg-blue-50 text-blue-700 ring-blue-100',
      delivery: 'bg-orange-50 text-orange-700 ring-orange-100',
      staff: 'bg-slate-100 text-slate-700 ring-slate-200',
      billing: 'bg-violet-50 text-violet-700 ring-violet-100',
      developer: 'bg-indigo-50 text-indigo-700 ring-indigo-100',
    };
    return styles[role] || 'bg-gray-100 text-gray-700 ring-gray-200';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#81877c]">
            <Users className="h-3.5 w-3.5" /> People & access
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#20241f] sm:text-3xl">Staff & access</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#70766d]">Manage staff identities, operational roles and account availability.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void fetchStaff(true)} disabled={refreshing || loading} className="inline-flex items-center gap-2 rounded-xl border border-[#dedfd6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#495047] transition hover:bg-[#f7f8f4] disabled:opacity-50">
            {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh
          </button>
          <button type="button" onClick={() => downloadCsv(filteredStaff)} disabled={!filteredStaff.length} className="inline-flex items-center gap-2 rounded-xl border border-[#dedfd6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#495047] transition hover:bg-[#f7f8f4] disabled:opacity-50">
            <Download className="h-4 w-4" /> Export CSV
          </button>
          {hasPermission('staff.permissions.manage') && <Link to="/admin/access" className="inline-flex items-center gap-2 rounded-xl border border-[#dedfd6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#495047] transition hover:bg-[#f7f8f4]">Access control</Link>}
          {hasPermission('staff.invite') && <button type="button" onClick={() => setShowForm(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#202820] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#344234]">
            <UserPlus className="h-4 w-4" /> Add staff
          </button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: 'Total staff', value: staff.length, note: 'All registered staff accounts', icon: Users },
          { label: 'Active accounts', value: activeCount, note: 'Currently enabled', icon: ShieldCheck },
          { label: 'Inactive accounts', value: inactiveCount, note: `${adminCount} active administrator${adminCount === 1 ? '' : 's'}`, icon: Truck },
        ].map((metric) => {
          const Icon = metric.icon;
          return <div key={metric.label} className="rounded-2xl border border-[#e7e8e0] bg-white p-4 shadow-[0_3px_14px_rgba(25,35,20,0.035)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#7b8177]">{metric.label}</span>
              <span className="rounded-xl bg-[#f3f5ef] p-2 text-[#64715e]"><Icon className="h-4 w-4" /></span>
            </div>
            <p className="mt-3 text-2xl font-bold tabular-nums text-[#20271f]">{metric.value}</p>
            <p className="mt-1 text-xs text-[#858b81]">{metric.note}</p>
          </div>;
        })}
      </div>

      <div className="rounded-2xl border border-[#e7e8e0] bg-white p-4 shadow-[0_3px_14px_rgba(25,35,20,0.035)]">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#30372e]"><Filter className="h-4 w-4" /> Directory filters</div>
        <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_190px_170px]">
          <label className="relative block">
            <span className="sr-only">Search staff</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#92988d]" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, phone or vehicle..." className="w-full rounded-xl border border-[#e2e4db] bg-[#fbfcf9] py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-[#829178] focus:bg-white" />
          </label>
          <label className="block">
            <span className="sr-only">Filter by role</span>
            <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value as StaffRoleFilter)} className="w-full rounded-xl border border-[#e2e4db] bg-[#fbfcf9] px-3 py-2.5 text-sm outline-none focus:border-[#829178]">
              <option value="all">All roles</option>
              <option value="admin">Administrator</option>
              <option value="manager">Manager</option>
              <option value="delivery">Delivery partner</option>
              <option value="staff">Operations staff</option>
              <option value="billing">Billing staff</option>
              <option value="developer">Developer</option>
            </select>
          </label>
          <label className="block">
            <span className="sr-only">Filter by account status</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)} className="w-full rounded-xl border border-[#e2e4db] bg-[#fbfcf9] px-3 py-2.5 text-sm outline-none focus:border-[#829178]">
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#858b81]">
          <span>{filteredStaff.length} matching account{filteredStaff.length === 1 ? '' : 's'}</span>
          {(search || roleFilter !== 'all' || statusFilter !== 'all') && <button type="button" onClick={() => { setSearch(''); setRoleFilter('all'); setStatusFilter('all'); }} className="font-semibold text-[#53634e] hover:underline">Clear filters</button>}
        </div>
      </div>

      <div className="rounded-2xl border border-[#e7e8e0] bg-white shadow-[0_3px_14px_rgba(25,35,20,0.035)]">
        <div className="flex flex-col gap-1 border-b border-[#eff0ea] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="font-semibold text-[#283027]">Staff directory</h2>
            <p className="mt-0.5 text-xs text-[#858b81]">Account availability and existing role assignments</p>
          </div>
          <span className="text-xs text-[#858b81]">Page {Math.min(page, pageCount)} of {pageCount}</span>
        </div>

        {loadError ? (
          <div role="alert" className="m-4 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">
            <div className="flex items-start gap-2"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><div className="min-w-0 flex-1"><p className="font-semibold">Staff directory unavailable</p><p className="mt-1 break-words">{loadError}</p></div></div>
            <button type="button" onClick={() => void fetchStaff()} className="mt-3 font-semibold underline">Try again</button>
          </div>
        ) : loading ? (
          <div className="space-y-3 p-5">{Array.from({ length: 5 }).map((_, index) => <div key={index} className="h-14 animate-pulse rounded-xl bg-[#f2f3ee]" />)}</div>
        ) : visibleStaff.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <Users className="mx-auto h-10 w-10 text-[#c4c9be]" />
            <h3 className="mt-3 font-semibold text-[#454d42]">No staff accounts found</h3>
            <p className="mt-1 text-sm text-[#858b81]">Try changing the filters or add a staff account.</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-left text-sm">
                <thead className="bg-[#fafbf8] text-[11px] font-semibold uppercase tracking-wide text-[#81877c]">
                  <tr>
                    <th className="px-5 py-3">Staff member</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Vehicle</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3">Status</th><th className="px-5 py-3 text-right">Account action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f1eb]">
                  {visibleStaff.map((member) => {
                    const isUpdating = updatingIds.has(member.id);
                    const isSelf = member.id === userId;
                    const isProtectedAdmin = member.role === 'admin';
                    return <tr key={member.id} className="transition-colors hover:bg-[#fbfcf9]">
                      <td className="px-5 py-3.5"><p className="font-semibold text-[#30372e]">{member.full_name || 'Unnamed staff'}</p><p className="mt-0.5 font-mono text-[11px] text-[#979d92]">{member.id.slice(0, 8)}…</p></td>
                      <td className="px-4 py-3.5"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${roleBadge(member.role)}`}>{ROLE_LABELS[member.role] || member.role}</span></td>
                      <td className="px-4 py-3.5 text-[#656d62]"><p>{member.email}</p><p className="mt-0.5 text-xs text-[#92988d]">{member.phone || 'No phone recorded'}</p></td>
                      <td className="px-4 py-3.5 text-[#656d62]">{member.vehicle || '—'}</td>
                      <td className="px-4 py-3.5 text-xs text-[#858b81]">{member.created_at ? new Date(member.created_at).toLocaleDateString('en-IN') : '—'}</td>
                      <td className="px-4 py-3.5"><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${member.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}><span className={`h-1.5 w-1.5 rounded-full ${member.is_active ? 'bg-emerald-500' : 'bg-slate-400'}`} />{member.is_active ? 'Active' : 'Inactive'}</span></td>
                      <td className="px-5 py-3.5 text-right">
                        {isSelf ? <span className="text-xs text-[#899084]">Current account</span> : isProtectedAdmin ? <span className="text-xs text-[#899084]">Protected account</span> : <button type="button" onClick={() => void toggleActive(member)} disabled={isUpdating} className={`inline-flex min-w-[104px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${member.is_active ? 'border border-[#e4d8d1] bg-white text-[#9b5141] hover:bg-[#fff8f5]' : 'bg-[#263326] text-white hover:bg-[#3c4d3b]'}`}>
                          {isUpdating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}{member.is_active ? 'Deactivate' : 'Activate'}
                        </button>}
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-[#eff0ea] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="text-xs text-[#858b81]">Showing {filteredStaff.length ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, filteredStaff.length)} of {filteredStaff.length}</p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1} className="rounded-lg border border-[#e2e4db] px-3 py-2 text-xs font-semibold text-[#596154] disabled:opacity-40">Previous</button>
                <span className="min-w-16 text-center text-xs tabular-nums text-[#737a6f]">{page} / {pageCount}</span>
                <button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page >= pageCount} className="rounded-lg border border-[#e2e4db] px-3 py-2 text-xs font-semibold text-[#596154] disabled:opacity-40">Next</button>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-[#e6e8df] bg-[#f8f9f5] p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#6f7e65]" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#394335]">Database-enforced role and permission model</h3>
            <p className="mt-1 text-xs leading-5 text-[#747d6f]">Legacy staff.role values are preserved for existing integrations and mapped to explicit access roles. Administrative routes check permissions from the database, while staff activation and role assignment use protected RPCs. The owner can configure role permissions from Access Control.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(ROLE_DESCRIPTIONS).map(([role, description]) => <div key={role} className="rounded-xl border border-[#e7e9e2] bg-white p-3"><p className="text-xs font-semibold text-[#465141]">{ROLE_LABELS[role]}</p><p className="mt-1 text-[11px] leading-4 text-[#81897c]">{description}</p></div>)}
            </div>
          </div>
        </div>
      </div>

      {showForm && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#172015]/45 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !creating) setShowForm(false); }}>
        <motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#e6e8df] bg-white p-5 shadow-2xl sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-[#829078]">People & access</p><h2 className="mt-1 text-xl font-bold text-[#273026]">Add staff member</h2><p className="mt-1 text-sm text-[#7d8578]">Create an authenticated staff account using the existing secure Edge Function.</p></div>
            <button type="button" onClick={() => setShowForm(false)} disabled={creating} aria-label="Close add staff dialog" className="rounded-xl p-2 text-[#6d7568] transition hover:bg-[#f2f4ef] disabled:opacity-40"><X className="h-5 w-5" /></button>
          </div>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-[#4e5749]">Full name<input required maxLength={120} autoComplete="name" value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]" /></label>
              <label className="text-sm font-medium text-[#4e5749]">Email<input required type="email" maxLength={254} autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]" /></label>
              <label className="text-sm font-medium text-[#4e5749]">Temporary password<input required type="password" minLength={6} maxLength={128} autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]" /><span className="mt-1 block text-[11px] font-normal text-[#8b9186]">The staff member should change this after first access if the existing account flow supports it.</span></label>
              <label className="text-sm font-medium text-[#4e5749]">Phone<input type="tel" maxLength={32} autoComplete="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]" /></label>
              <label className="text-sm font-medium text-[#4e5749]">Existing role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#899982]"><option value="delivery">Delivery partner</option><option value="staff">Operations staff</option><option value="billing">Billing staff</option><option value="manager">Manager</option></select></label>
              {form.role === 'delivery' && <label className="text-sm font-medium text-[#4e5749]">Vehicle (optional)<input maxLength={80} placeholder="Bike, scooter, van…" value={form.vehicle} onChange={(event) => setForm({ ...form, vehicle: event.target.value })} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]" /></label>}
            </div>
            <div className="rounded-xl border border-[#e9ebdf] bg-[#fafbf7] p-3 text-xs leading-5 text-[#737b6d]">This legacy role is preserved for compatibility. The database trigger maps it to the corresponding access role; additional permissions are managed separately in Access Control.</div>
            <div className="flex flex-col-reverse gap-2 border-t border-[#eff0ea] pt-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowForm(false)} disabled={creating} className="rounded-xl border border-[#dfe2d8] px-4 py-2.5 text-sm font-semibold text-[#555e50] disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={creating} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#263326] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#3c4d3b] disabled:opacity-50">{creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}{creating ? 'Creating account…' : 'Create staff account'}</button>
            </div>
          </form>
        </motion.div>
      </div>}
    </div>
  );
}
