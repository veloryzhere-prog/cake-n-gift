import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, ChevronRight, Loader2, Plus, RefreshCw, Save, ShieldCheck, Users, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';

type Permission = { permission_key: string; module: string; action: string; description: string };
type AccessRole = { role_key: string; name: string; description: string; is_system: boolean; is_active: boolean; permissions: string[] };
type PermissionOverride = { permission_key: string; effect: boolean; reason: string; changed_at: string };
type StaffRow = { id: string; email: string; full_name: string; legacy_role: string; is_active: boolean; role_keys: string[]; overrides?: PermissionOverride[] };
type AccessMatrix = { roles: AccessRole[]; permissions: Permission[]; staff: StaffRow[] };

const LEGACY_LABELS: Record<string, string> = {
  admin: 'Administrator', manager: 'Legacy manager', delivery: 'Delivery', staff: 'Operations staff', billing: 'Billing', developer: 'Developer',
};

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export default function AdminAccess() {
  const { showToast, userId, hasPermission, refreshAccessContext } = useStore();
  const [matrix, setMatrix] = useState<AccessMatrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');
  const [selectedRoleKey, setSelectedRoleKey] = useState('system_admin');
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [newRoleKey, setNewRoleKey] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  const [assigningStaff, setAssigningStaff] = useState<StaffRow | null>(null);
  const [draftRoleKeys, setDraftRoleKeys] = useState<string[]>([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [overrideStaff, setOverrideStaff] = useState<StaffRow | null>(null);
  const [overridePermissionKey, setOverridePermissionKey] = useState('');
  const [overrideEffect, setOverrideEffect] = useState<'allow' | 'deny'>('allow');
  const [overrideReason, setOverrideReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const [matrixResult, staffResult] = await Promise.all([
        supabase.rpc('admin_get_access_matrix'),
        supabase.rpc('admin_list_staff_access'),
      ]);
      if (matrixResult.error) throw matrixResult.error;
      if (staffResult.error) throw staffResult.error;
      const raw = (matrixResult.data || {}) as Omit<AccessMatrix, 'staff'>;
      const staff = (staffResult.data || []) as unknown as StaffRow[];
      const next: AccessMatrix = { roles: raw.roles || [], permissions: raw.permissions || [], staff: staff as AccessMatrix['staff'] };
      setMatrix(next);
      const currentRole = next.roles.find((role) => role.role_key === selectedRoleKey) || next.roles.find((role) => role.role_key !== 'owner') || next.roles[0];
      if (currentRole) {
        setSelectedRoleKey(currentRole.role_key);
        setDraftPermissions([...currentRole.permissions]);
      }
    } catch (error) {
      const message = errorText(error, 'Access configuration could not be loaded.');
      setPageError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedRoleKey, showToast]);

  useEffect(() => { void load(); }, [load]);

  const selectedRole = matrix?.roles.find((role) => role.role_key === selectedRoleKey) || null;
  const groupedPermissions = useMemo(() => {
    const groups = new Map<string, Permission[]>();
    for (const permission of matrix?.permissions || []) {
      const values = groups.get(permission.module) || [];
      values.push(permission);
      groups.set(permission.module, values);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [matrix?.permissions]);

  const filteredStaff = useMemo(() => {
    const query = staffSearch.trim().toLowerCase();
    return (matrix?.staff || []).filter((member) => !query || [member.full_name, member.email, member.legacy_role, ...member.role_keys].some((v) => v.toLowerCase().includes(query)));
  }, [matrix?.staff, staffSearch]);

  const changeSelectedRole = (key: string) => {
    const role = matrix?.roles.find((item) => item.role_key === key);
    setSelectedRoleKey(key);
    setDraftPermissions(role ? [...role.permissions] : []);
  };

  const togglePermission = (key: string, checked: boolean) => {
    setDraftPermissions((current) => checked ? [...current, key] : current.filter((item) => item !== key));
  };

  const saveRolePermissions = async () => {
    if (!selectedRole || selectedRole.role_key === 'owner') return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('admin_update_role_permissions', {
        p_role_key: selectedRole.role_key,
        p_permission_keys: draftPermissions,
      });
      if (error) throw error;
      showToast(`Permissions saved for ${selectedRole.name}`);
      await load();
      await refreshAccessContext();
    } catch (error) {
      showToast(errorText(error, 'Permissions could not be saved.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const createRole = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase.rpc('admin_create_access_role', {
        p_role_key: newRoleKey.trim().toLowerCase().replace(/\s+/g, '_'),
        p_name: newRoleName.trim(),
        p_description: newRoleDescription.trim(),
      });
      if (error) throw error;
      showToast('Custom role created. Add its permissions before assigning it.');
      setRoleDialogOpen(false);
      setNewRoleKey(''); setNewRoleName(''); setNewRoleDescription('');
      await load();
    } catch (error) {
      showToast(errorText(error, 'Role could not be created.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openStaffRoles = (member: StaffRow) => {
    setAssigningStaff(member);
    setDraftRoleKeys([...member.role_keys]);
  };

  const saveStaffRoles = async () => {
    if (!assigningStaff) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('admin_assign_staff_roles', {
        p_staff_id: assigningStaff.id,
        p_role_keys: draftRoleKeys,
      });
      if (error) throw error;
      showToast(`Access roles updated for ${assigningStaff.full_name}`);
      setAssigningStaff(null);
      await load();
    } catch (error) {
      showToast(errorText(error, 'Staff roles could not be updated.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const savePermissionOverride = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!overrideStaff || !overridePermissionKey || overrideReason.trim().length < 5) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('admin_set_staff_permission_override', {
        p_staff_id: overrideStaff.id,
        p_permission_key: overridePermissionKey,
        p_effect: overrideEffect === 'allow',
        p_reason: overrideReason.trim(),
      });
      if (error) throw error;
      showToast(`Permission override saved for ${overrideStaff.full_name}`);
      setOverrideReason('');
      await load();
      setOverrideStaff((current) => current ? { ...current, overrides: [...(current.overrides || []).filter((item) => item.permission_key !== overridePermissionKey), { permission_key: overridePermissionKey, effect: overrideEffect === 'allow', reason: overrideReason.trim(), changed_at: new Date().toISOString() }] } : current);
      await refreshAccessContext();
    } catch (error) {
      showToast(errorText(error, 'Permission override could not be saved.'), 'error');
    } finally { setSaving(false); }
  };

  const clearPermissionOverride = async (permissionKey: string) => {
    if (!overrideStaff) return;
    const reason = window.prompt('Why are you clearing this override?');
    if (!reason || reason.trim().length < 5) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('admin_clear_staff_permission_override', {
        p_staff_id: overrideStaff.id, p_permission_key: permissionKey, p_reason: reason.trim(),
      });
      if (error) throw error;
      showToast('Permission override cleared.');
      await load();
      setOverrideStaff((current) => current ? { ...current, overrides: (current.overrides || []).filter((item) => item.permission_key !== permissionKey) } : current);
      await refreshAccessContext();
    } catch (error) {
      showToast(errorText(error, 'Permission override could not be cleared.'), 'error');
    } finally { setSaving(false); }
  };

  if (loading && !matrix) {
    return <div className="flex min-h-[45vh] items-center justify-center gap-3 text-sm text-[#747d70]"><Loader2 className="h-5 w-5 animate-spin" /> Loading role and permission configuration…</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#81877c]">People & governance</p>
          <h1 className="text-2xl font-bold tracking-tight text-[#20241f] sm:text-3xl">Access control</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#70766d]">Manage database-backed roles, permission grants and staff assignments. Legacy staff roles remain intact for compatibility.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#dedfd6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#495047] disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
          {hasPermission('staff.roles.manage') && <button onClick={() => setRoleDialogOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#263326] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3c4d3b]"><Plus className="h-4 w-4" /> Create role</button>}
        </div>
      </div>

      {pageError && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{pageError}</div>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#e7e8e0] bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#7b8177]">Access roles</p><p className="mt-2 text-2xl font-bold text-[#20271f]">{matrix?.roles.length || 0}</p><p className="mt-1 text-xs text-[#858b81]">System and custom roles</p></div>
        <div className="rounded-2xl border border-[#e7e8e0] bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#7b8177]">Permissions</p><p className="mt-2 text-2xl font-bold text-[#20271f]">{matrix?.permissions.length || 0}</p><p className="mt-1 text-xs text-[#858b81]">Explicit permission keys</p></div>
        <div className="rounded-2xl border border-[#e7e8e0] bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-[#7b8177]">Staff identities</p><p className="mt-2 text-2xl font-bold text-[#20271f]">{matrix?.staff.length || 0}</p><p className="mt-1 text-xs text-[#858b81]">Legacy role mapped to RBAC</p></div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-[#e7e8e0] bg-white p-3 shadow-[0_3px_14px_rgba(25,35,20,0.035)]">
          <div className="px-2 pb-3 pt-1"><h2 className="text-sm font-semibold text-[#30372e]">Role catalogue</h2><p className="mt-1 text-xs text-[#858b81]">Choose a role to inspect its permissions.</p></div>
          <div className="space-y-1">
            {(matrix?.roles || []).map((role) => (
              <button key={role.role_key} onClick={() => changeSelectedRole(role.role_key)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${selectedRoleKey === role.role_key ? 'bg-[#edf4ed] text-[#285b3b]' : 'text-[#596154] hover:bg-[#f7f7f3]'}`}>
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f1f3ed]"><ShieldCheck size={17} /></div>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{role.name}</span><span className="block text-[11px] text-[#8a9187]">{role.is_system ? 'System role' : 'Custom role'} · {role.permissions.length} permissions</span></span>
                <ChevronRight size={15} className="shrink-0 opacity-50" />
              </button>
            ))}
          </div>
        </aside>

        <section className="rounded-2xl border border-[#e7e8e0] bg-white p-4 shadow-[0_3px_14px_rgba(25,35,20,0.035)] sm:p-5">
          {selectedRole ? <>
            <div className="flex flex-col gap-3 border-b border-[#eff0ea] pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-bold text-[#273026]">{selectedRole.name}</h2><span className="rounded-full bg-[#f1f3ed] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#68745f]">{selectedRole.role_key}</span></div><p className="mt-1 text-sm text-[#7d8578]">{selectedRole.description}</p></div>
              {selectedRole.role_key === 'owner' ? <span className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">Protected owner role</span> : <button onClick={() => void saveRolePermissions()} disabled={saving || !hasPermission('staff.permissions.manage')} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#263326] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Save size={15} /> {saving ? 'Saving…' : 'Save permissions'}</button>}
            </div>
            {selectedRole.role_key === 'owner' && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">Owner permissions cannot be modified. Use a separate system administrator or custom role for delegated access.</div>}
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {groupedPermissions.map(([module, permissions]) => (
                <div key={module} className="rounded-xl border border-[#e9ebe4] p-3">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.12em] text-[#737d6d]">{module}</h3>
                  <div className="space-y-2">
                    {permissions.map((permission) => {
                      const checked = draftPermissions.includes(permission.permission_key);
                      return <label key={permission.permission_key} className={`flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 transition ${checked ? 'bg-[#f4f7f1]' : 'hover:bg-[#fafbf8]'} ${selectedRole.role_key === 'owner' ? 'cursor-not-allowed opacity-75' : ''}`}>
                        <input type="checkbox" checked={checked} disabled={selectedRole.role_key === 'owner'} onChange={(event) => togglePermission(permission.permission_key, event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-[#cbd2c4] text-[#416b49] focus:ring-[#759275]" />
                        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-[#465141]">{permission.action}</span><span className="mt-0.5 block text-[11px] leading-4 text-[#858d80]">{permission.description}</span><code className="mt-1 block text-[10px] text-[#a1a79d]">{permission.permission_key}</code></span>
                        {checked && <Check size={14} className="mt-0.5 text-[#5d835e]" />}
                      </label>;
                    })}
                  </div>
                </div>
              ))}
            </div>
          </> : <div className="py-16 text-center text-sm text-[#81897c]">Choose a role.</div>}
        </section>
      </div>

      <section className="rounded-2xl border border-[#e7e8e0] bg-white p-4 shadow-[0_3px_14px_rgba(25,35,20,0.035)] sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><div className="flex items-center gap-2 text-sm font-semibold text-[#30372e]"><Users size={17} /> Staff role assignments</div><p className="mt-1 text-xs text-[#858b81]">Assign one or more roles to each staff account. Legacy staff.role remains unchanged.</p></div><input value={staffSearch} onChange={(event) => setStaffSearch(event.target.value)} placeholder="Search staff…" className="w-full rounded-xl border border-[#e2e4db] bg-[#fbfcf9] px-3 py-2.5 text-sm outline-none focus:border-[#829178] sm:max-w-xs" /></div>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] border-separate border-spacing-0 text-left"><thead><tr className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#91988e]"><th className="border-b border-[#eceee7] px-3 py-3">Staff member</th><th className="border-b border-[#eceee7] px-3 py-3">Legacy role</th><th className="border-b border-[#eceee7] px-3 py-3">Access roles</th><th className="border-b border-[#eceee7] px-3 py-3">Status</th><th className="border-b border-[#eceee7] px-3 py-3 text-right">Action</th></tr></thead><tbody>{filteredStaff.map((member) => <tr key={member.id} className="text-sm"><td className="border-b border-[#f0f1ec] px-3 py-3"><span className="block font-semibold text-[#354033]">{member.full_name}</span><span className="text-xs text-[#8b9287]">{member.email}</span></td><td className="border-b border-[#f0f1ec] px-3 py-3 text-xs text-[#6e776a]">{LEGACY_LABELS[member.legacy_role] || member.legacy_role}</td><td className="border-b border-[#f0f1ec] px-3 py-3"><div className="flex max-w-[380px] flex-wrap gap-1">{member.role_keys.map((key) => <span key={key} className="rounded-full bg-[#f1f4ee] px-2 py-1 text-[10px] font-semibold text-[#5e6b56]">{matrix?.roles.find((role) => role.role_key === key)?.name || key}</span>)}</div></td><td className="border-b border-[#f0f1ec] px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${member.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{member.is_active ? 'Active' : 'Inactive'}</span></td><td className="border-b border-[#f0f1ec] px-3 py-3 text-right"><div className="inline-flex flex-wrap justify-end gap-2"><button onClick={() => openStaffRoles(member)} disabled={member.id === userId || !hasPermission('staff.roles.assign')} className="rounded-lg border border-[#dfe3d9] px-3 py-2 text-xs font-semibold text-[#52604d] hover:bg-[#f7f9f4] disabled:cursor-not-allowed disabled:opacity-40">Assign roles</button><button onClick={() => { setOverrideStaff(member); setOverridePermissionKey(matrix?.permissions[0]?.permission_key || ''); setOverrideEffect('allow'); setOverrideReason(''); }} disabled={member.id === userId || !hasPermission('staff.permissions.manage')} className="rounded-lg border border-[#dfe3d9] px-3 py-2 text-xs font-semibold text-[#52604d] hover:bg-[#f7f9f4] disabled:cursor-not-allowed disabled:opacity-40">Overrides ({member.overrides?.length || 0})</button></div></td></tr>)}</tbody></table>{filteredStaff.length === 0 && <div className="py-10 text-center text-sm text-[#8a9186]">No staff accounts match this search.</div>}</div>
      </section>

      {roleDialogOpen && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#172015]/45 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setRoleDialogOpen(false); }}><motion.form initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} onSubmit={createRole} className="w-full max-w-lg space-y-4 rounded-2xl border border-[#e6e8df] bg-white p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-[#829078]">Access control</p><h2 className="mt-1 text-xl font-bold text-[#273026]">Create custom role</h2></div><button type="button" onClick={() => setRoleDialogOpen(false)} disabled={saving} className="rounded-lg p-2 text-[#727c6d] hover:bg-[#f3f5ef]"><X size={18}/></button></div><label className="block text-sm font-medium text-[#4e5749]">Role name<input required maxLength={80} value={newRoleName} onChange={(event) => { setNewRoleName(event.target.value); setNewRoleKey(event.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')); }} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]"/></label><label className="block text-sm font-medium text-[#4e5749]">Role key<input required pattern="[a-z][a-z0-9_]{1,47}" value={newRoleKey} onChange={(event) => setNewRoleKey(event.target.value.toLowerCase())} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]"/></label><label className="block text-sm font-medium text-[#4e5749]">Description<textarea maxLength={500} value={newRoleDescription} onChange={(event) => setNewRoleDescription(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]"/></label><div className="rounded-xl bg-[#f7f9f4] p-3 text-xs text-[#6d7866]">A new role starts with no permissions. Select the role after creation and grant only the required capabilities.</div><div className="flex justify-end gap-2 border-t border-[#eff0ea] pt-4"><button type="button" onClick={() => setRoleDialogOpen(false)} disabled={saving} className="rounded-xl border border-[#dfe2d8] px-4 py-2.5 text-sm font-semibold text-[#555e50]">Cancel</button><button type="submit" disabled={saving || !newRoleKey || !newRoleName.trim()} className="inline-flex items-center gap-2 rounded-xl bg-[#263326] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? <Loader2 size={15} className="animate-spin"/> : <Plus size={15}/>}Create role</button></div></motion.form></div>}

      {assigningStaff && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#172015]/45 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setAssigningStaff(null); }}><motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#e6e8df] bg-white p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-[#829078]">Staff access</p><h2 className="mt-1 text-xl font-bold text-[#273026]">{assigningStaff.full_name}</h2><p className="mt-1 text-xs text-[#838b7d]">Select one or more access roles.</p></div><button type="button" onClick={() => setAssigningStaff(null)} disabled={saving} className="rounded-lg p-2 text-[#727c6d] hover:bg-[#f3f5ef]"><X size={18}/></button></div><div className="mt-4 space-y-2">{(matrix?.roles || []).map((role) => <label key={role.role_key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${draftRoleKeys.includes(role.role_key) ? 'border-[#b8cbb4] bg-[#f4f8f1]' : 'border-[#e6e9e1] hover:bg-[#fafbf8]'}`}><input type="checkbox" checked={draftRoleKeys.includes(role.role_key)} onChange={(event) => setDraftRoleKeys((current) => event.target.checked ? [...current, role.role_key] : current.filter((key) => key !== role.role_key))} className="mt-0.5 h-4 w-4 rounded border-[#cbd2c4] text-[#416b49] focus:ring-[#759275]"/><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-[#465141]">{role.name}</span><span className="mt-0.5 block text-xs text-[#858d80]">{role.description}</span></span><span className="text-[10px] text-[#9aa195]">{role.permissions.length} permissions</span></label>)}</div><div className="mt-4 flex justify-end gap-2 border-t border-[#eff0ea] pt-4"><button type="button" onClick={() => setAssigningStaff(null)} disabled={saving} className="rounded-xl border border-[#dfe2d8] px-4 py-2.5 text-sm font-semibold text-[#555e50]">Cancel</button><button type="button" onClick={() => void saveStaffRoles()} disabled={saving || draftRoleKeys.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-[#263326] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? <Loader2 size={15} className="animate-spin"/> : <Save size={15}/>}Save roles</button></div></motion.div></div>}

      {overrideStaff && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-[#172015]/45 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setOverrideStaff(null); }}><motion.div initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#e6e8df] bg-white p-5 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-[#829078]">Individual access override</p><h2 className="mt-1 text-xl font-bold text-[#273026]">{overrideStaff.full_name}</h2><p className="mt-1 text-xs text-[#838b7d]">Overrides take precedence over role grants. Every change requires a reason and is audited.</p></div><button type="button" onClick={() => setOverrideStaff(null)} disabled={saving} className="rounded-lg p-2 text-[#727c6d] hover:bg-[#f3f5ef]"><X size={18}/></button></div><form onSubmit={savePermissionOverride} className="mt-5 grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-[#56604f] sm:col-span-2">Permission<select required value={overridePermissionKey} onChange={(event) => setOverridePermissionKey(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm">{(matrix?.permissions || []).map((permission) => <option key={permission.permission_key} value={permission.permission_key}>{permission.permission_key} — {permission.description}</option>)}</select></label><label className="block text-xs font-semibold text-[#56604f]">Effect<select value={overrideEffect} onChange={(event) => setOverrideEffect(event.target.value as 'allow' | 'deny')} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm"><option value="allow">Explicitly allow</option><option value="deny">Explicitly deny</option></select></label><label className="block text-xs font-semibold text-[#56604f]">Reason (minimum 5 characters)<input required minLength={5} maxLength={1000} value={overrideReason} onChange={(event) => setOverrideReason(event.target.value)} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm" placeholder="Business reason for this exception"/></label><div className="sm:col-span-2 flex justify-end"><button type="submit" disabled={saving || !overridePermissionKey || overrideReason.trim().length < 5} className="inline-flex items-center gap-2 rounded-xl bg-[#263326] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? <Loader2 size={15} className="animate-spin"/> : <Save size={15}/>} Save override</button></div></form><div className="mt-5 border-t border-[#eff0ea] pt-4"><h3 className="text-sm font-semibold text-[#30372e]">Current overrides</h3>{(overrideStaff.overrides || []).length ? <div className="mt-3 space-y-2">{overrideStaff.overrides?.map((item) => <div key={item.permission_key} className="flex flex-col gap-2 rounded-xl border border-[#e9ebe4] p-3 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><code className="break-all text-xs font-semibold text-[#465141]">{item.permission_key}</code><p className="mt-1 text-xs text-[#737d6d]">{item.effect ? 'Explicitly allowed' : 'Explicitly denied'} · {item.reason}</p><p className="mt-1 text-[10px] text-[#9aa195]">{new Date(item.changed_at).toLocaleString()}</p></div><button type="button" disabled={saving} onClick={() => void clearPermissionOverride(item.permission_key)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">Clear override</button></div>)}</div> : <p className="mt-2 rounded-xl bg-[#f8f9f6] p-3 text-xs text-[#858d80]">No individual overrides. This staff member inherits permissions from assigned roles.</p>}</div></motion.div></div>}
    </div>
  );
}
