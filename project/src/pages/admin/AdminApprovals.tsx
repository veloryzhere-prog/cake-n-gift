import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Clock3, Loader2, Plus, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';

type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
type ApprovalRequest = {
  id: string;
  request_type: string;
  entity_type: string;
  entity_id: string | null;
  reason: string;
  payload: Record<string, unknown>;
  status: ApprovalStatus;
  requested_by: string;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  expires_at: string;
};

const REQUEST_TYPES = [
  { value: 'refund', label: 'Refund' },
  { value: 'stock_adjustment', label: 'Stock adjustment' },
  { value: 'price_change', label: 'Price change' },
  { value: 'staff_role_change', label: 'Staff role change' },
  { value: 'staff_deactivation', label: 'Staff deactivation' },
  { value: 'system_change', label: 'System change' },
] as const;

function messageOf(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown date' : date.toLocaleString();
}

function statusStyle(status: ApprovalStatus) {
  if (status === 'approved') return 'bg-emerald-50 text-emerald-700';
  if (status === 'rejected' || status === 'expired') return 'bg-rose-50 text-rose-700';
  if (status === 'cancelled') return 'bg-slate-100 text-slate-600';
  return 'bg-amber-50 text-amber-800';
}

export default function AdminApprovals() {
  const { showToast, hasPermission, userId } = useStore();
  const canReview = hasPermission('system.approvals.review');
  const canRequest = hasPermission('system.approvals.request');
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [myRequests, setMyRequests] = useState<ApprovalRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestType, setRequestType] = useState<(typeof REQUEST_TYPES)[number]['value']>('refund');
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const tasks: PromiseLike<{ data: unknown; error: { message?: string } | null }>[] = [];
      if (canReview) {
        tasks.push(supabase.rpc('admin_list_approval_requests', { p_status: statusFilter }));
      }
      if (canRequest) {
        tasks.push(supabase.rpc('admin_list_my_approval_requests'));
      }
      const results = await Promise.all(tasks);
      let index = 0;
      if (canReview) {
        const result = results[index++];
        if (result.error) throw new Error(result.error.message || 'Approval queue could not be loaded.');
        setRequests((result.data || []) as ApprovalRequest[]);
      } else {
        setRequests([]);
      }
      if (canRequest) {
        const result = results[index];
        if (result.error) throw new Error(result.error.message || 'Your approval requests could not be loaded.');
        setMyRequests((result.data || []) as ApprovalRequest[]);
      } else {
        setMyRequests([]);
      }
    } catch (error) {
      const message = messageOf(error, 'Approval records could not be loaded.');
      setPageError(message);
      showToast(message, 'error');
    } finally {
      setLoading(false);
    }
  }, [canRequest, canReview, statusFilter, showToast]);

  useEffect(() => { void load(); }, [load]);

  const createRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canRequest) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('admin_create_approval_request', {
        p_request_type: requestType,
        p_entity_type: entityType.trim(),
        p_entity_id: entityId.trim() || null,
        p_reason: reason.trim(),
        p_payload: details.trim() ? { details: details.trim() } : {},
      });
      if (error) throw error;
      if (!data) throw new Error('The approval request was not created.');
      showToast('Approval request submitted.');
      setRequestOpen(false);
      setEntityType(''); setEntityId(''); setReason(''); setDetails('');
      await load();
    } catch (error) {
      showToast(messageOf(error, 'Approval request could not be submitted.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const reviewRequest = async (item: ApprovalRequest, decision: 'approved' | 'rejected') => {
    if (!canReview || item.requested_by === userId) return;
    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('admin_review_approval_request', {
        p_request_id: item.id,
        p_decision: decision,
        p_note: (reviewNotes[item.id] || '').trim(),
      });
      if (error) throw error;
      const result = data as { success?: boolean; status?: string } | null;
      if (result?.status === 'expired') {
        showToast('This request expired before it could be reviewed.', 'info');
      } else if (!result?.success) {
        throw new Error('The request was not updated. Refresh the queue and try again.');
      } else {
        showToast(decision === 'approved' ? 'Approval recorded.' : 'Request rejected.', 'success');
      }
      await load();
    } catch (error) {
      showToast(messageOf(error, 'Approval decision could not be saved.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderRequest = (item: ApprovalRequest, allowReview: boolean) => {
    const ownRequest = item.requested_by === userId;
    const pending = item.status === 'pending';
    return (
      <motion.article layout key={item.id} className="rounded-2xl border border-[#e7e8e0] bg-white p-4 shadow-[0_3px_14px_rgba(25,35,20,0.035)] sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[#283126]">{REQUEST_TYPES.find((itemType) => itemType.value === item.request_type)?.label || item.request_type.replaceAll('_', ' ')}</h3>
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${statusStyle(item.status)}`}>{item.status}</span>
            </div>
            <p className="mt-1 text-xs text-[#7c8577]">{item.entity_type}{item.entity_id ? ` · ${item.entity_id}` : ''}</p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#8a9185]"><Clock3 size={13}/>{formatDate(item.created_at)}</span>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#4d5748]">{item.reason}</p>
        {typeof item.payload?.details === 'string' && item.payload.details.trim() && <div className="mt-3 rounded-xl bg-[#f7f8f4] p-3 text-xs leading-5 text-[#6f796a]">{item.payload.details}</div>}
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#98a091]">
          <span>Request ID: {item.id}</span>
          <span>Expires: {formatDate(item.expires_at)}</span>
          {item.reviewed_at && <span>Reviewed: {formatDate(item.reviewed_at)}</span>}
        </div>
        {item.review_note && <p className="mt-3 border-l-2 border-[#d9dfd2] pl-3 text-xs text-[#737c6e]">Review note: {item.review_note}</p>}
        {allowReview && pending && (
          <div className="mt-4 border-t border-[#eff0ea] pt-4">
            {ownRequest ? <p className="text-xs text-amber-800">You submitted this request. Another authorized reviewer must make the decision.</p> : <>
              <label className="block text-xs font-semibold text-[#687262]">Review note (optional)<textarea maxLength={1000} value={reviewNotes[item.id] || ''} onChange={(event) => setReviewNotes((current) => ({ ...current, [item.id]: event.target.value }))} rows={2} placeholder="Add the reason for your decision…" className="mt-1.5 w-full resize-y rounded-xl border border-[#e1e4da] bg-[#fbfcf9] px-3 py-2.5 text-sm outline-none focus:border-[#899982]" /></label>
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button onClick={() => void reviewRequest(item, 'rejected')} disabled={saving} className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><XCircle size={15}/> Reject</button>
                <button onClick={() => void reviewRequest(item, 'approved')} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#29442f] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#385840] disabled:opacity-50"><CheckCircle2 size={15}/> Approve</button>
              </div>
            </>}
          </div>
        )}
      </motion.article>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#81877c]">Governance & operations</p>
          <h1 className="text-2xl font-bold tracking-tight text-[#20241f] sm:text-3xl">Approval centre</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#70766d]">Submit and review sensitive-operation requests. Approval records do not execute the underlying business action automatically.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-[#dedfd6] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#495047] disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}/> Refresh</button>
          {canRequest && <button onClick={() => setRequestOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#263326] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3c4d3b]"><Plus size={16}/> New request</button>}
        </div>
      </div>

      {pageError && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{pageError}</div>}

      {canReview && <section className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-sm font-semibold text-[#30372e]">Review queue</h2><p className="mt-1 text-xs text-[#858b81]">Requests are reviewed by a different authorized staff member.</p></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border border-[#e2e4db] bg-white px-3 py-2 text-sm text-[#4f594a] outline-none focus:border-[#899982]"><option value="pending">Pending</option><option value="all">All requests</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="expired">Expired</option><option value="cancelled">Cancelled</option></select></div>
        {loading ? <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#e7e8e0] bg-white p-10 text-sm text-[#7b8476]"><Loader2 className="h-4 w-4 animate-spin"/> Loading review queue…</div> : requests.length ? <div className="grid gap-3">{requests.map((item) => renderRequest(item, true))}</div> : <div className="rounded-2xl border border-dashed border-[#dfe3d8] bg-white p-10 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-[#9aa392]"/><p className="mt-3 text-sm font-semibold text-[#424d3e]">No requests in this view</p><p className="mt-1 text-xs text-[#858d80]">New requests will appear here when submitted.</p></div>}
      </section>}

      {canRequest && <section className="space-y-3">
        <div><h2 className="text-sm font-semibold text-[#30372e]">My submitted requests</h2><p className="mt-1 text-xs text-[#858b81]">Track decisions on requests you have submitted.</p></div>
        {loading ? <div className="rounded-2xl border border-[#e7e8e0] bg-white p-6 text-sm text-[#7b8476]">Loading your requests…</div> : myRequests.length ? <div className="grid gap-3">{myRequests.map((item) => renderRequest(item, false))}</div> : <div className="rounded-2xl border border-dashed border-[#dfe3d8] bg-white p-8 text-center text-sm text-[#858d80]">You have not submitted any approval requests.</div>}
      </section>}

      {requestOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#172015]/50 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setRequestOpen(false); }}>
        <motion.form initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} onSubmit={createRequest} className="max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-[#e6e8df] bg-white p-5 shadow-2xl">
          <div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-[#829078]">Governance</p><h2 className="mt-1 text-xl font-bold text-[#273026]">Create approval request</h2></div><button type="button" onClick={() => setRequestOpen(false)} disabled={saving} className="rounded-lg px-3 py-2 text-sm text-[#727c6d] hover:bg-[#f3f5ef]">Close</button></div>
          <label className="block text-sm font-medium text-[#4e5749]">Request type<select value={requestType} onChange={(event) => setRequestType(event.target.value as typeof requestType)} className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]">{REQUEST_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium text-[#4e5749]">Entity type<input required minLength={2} maxLength={80} value={entityType} onChange={(event) => setEntityType(event.target.value)} placeholder="e.g. order, product, staff" className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]"/></label><label className="block text-sm font-medium text-[#4e5749]">Entity ID (optional)<input maxLength={120} value={entityId} onChange={(event) => setEntityId(event.target.value)} placeholder="Record ID or reference" className="mt-1.5 w-full rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]"/></label></div>
          <label className="block text-sm font-medium text-[#4e5749]">Reason<textarea required minLength={5} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} placeholder="Explain why this action needs approval…" className="mt-1.5 w-full resize-y rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]"/></label>
          <label className="block text-sm font-medium text-[#4e5749]">Supporting details (optional)<textarea maxLength={8000} value={details} onChange={(event) => setDetails(event.target.value)} rows={3} placeholder="Add non-sensitive context. Do not include passwords, payment credentials or private tokens." className="mt-1.5 w-full resize-y rounded-xl border border-[#e1e4da] px-3 py-2.5 text-sm outline-none focus:border-[#899982]"/></label>
          <div className="rounded-xl bg-[#f7f9f4] p-3 text-xs leading-5 text-[#6d7866]">A second authorized reviewer must approve this request. Approval records do not automatically perform the refund, price, stock or system change.</div>
          <div className="flex justify-end gap-2 border-t border-[#eff0ea] pt-4"><button type="button" onClick={() => setRequestOpen(false)} disabled={saving} className="rounded-xl border border-[#dfe2d8] px-4 py-2.5 text-sm font-semibold text-[#555e50]">Cancel</button><button type="submit" disabled={saving || !entityType.trim() || reason.trim().length < 5} className="inline-flex items-center gap-2 rounded-xl bg-[#263326] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? <Loader2 size={15} className="animate-spin"/> : <Plus size={15}/>}Submit request</button></div>
        </motion.form>
      </div>}
    </div>
  );
}
