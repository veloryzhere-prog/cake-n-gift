import { useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useStore } from '@/store/StoreContext';
import type { StaffRole } from '@/store/StoreContext';
import BrandLogo from '@/components/BrandLogo';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';

type Props = {
  allowedRoles?: Exclude<StaffRole, null>[];
  requiredPermission?: string;
  loginPath: string;
};

export default function ProtectedRoute({ allowedRoles = [], requiredPermission, loginPath }: Props) {
  const { userId, role, hasPermission, authReady, accessError, refreshAccessContext } = useStore();
  const location = useLocation();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50" role="status" aria-live="polite">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center gap-4">
          <BrandLogo variant="mark" className="h-12 w-12 animate-pulse rounded-xl bg-[#020617] p-1" imageClassName="h-full w-full object-cover" />
          <p className="text-sm text-gray-500">Checking your access…</p>
        </motion.div>
      </div>
    );
  }

  if (!userId) {
    return <Navigate to={loginPath} state={{ from: location.pathname }} replace />;
  }

  const authorized = requiredPermission
    ? hasPermission(requiredPermission)
    : allowedRoles.includes(role as Exclude<StaffRole, null>);

  if (authorized) return <Outlet />;

  const retryAccess = async () => {
    setRetrying(true);
    setRetryError('');
    try {
      await refreshAccessContext();
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : 'Access verification failed.');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f7f3] px-4 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-[#e4e8df] bg-white p-7 shadow-sm sm:p-9" aria-labelledby="admin-access-title">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f2f5ef] text-[#445b42]">
          {accessError ? <AlertCircle size={23} /> : <ShieldCheck size={23} />}
        </div>
        <h1 id="admin-access-title" className="mt-5 text-xl font-bold text-[#263326]">
          {accessError ? 'Admin access could not be verified' : 'This account does not have admin access'}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#687367]">
          {accessError || 'You are signed in, but this account does not have an active staff profile with the required admin permission. Ask the store owner to check the staff record and assigned access role.'}
        </p>
        {accessError && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            Expected database function: <code>get_my_access_context</code>. The app will not bypass this check or grant admin access locally.
          </div>
        )}
        {retryError && <p className="mt-3 text-xs text-red-600" role="alert">{retryError}</p>}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={retryAccess} disabled={retrying} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#2f4930] px-4 py-3 text-sm font-semibold text-white hover:bg-[#253b26] disabled:opacity-60">
            {retrying ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
            {retrying ? 'Checking…' : 'Retry access check'}
          </button>
          <Link to={loginPath} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe5da] px-4 py-3 text-sm font-semibold text-[#435342] hover:bg-[#f7f9f5]">
            <ArrowLeft size={16} /> Admin sign in
          </Link>
        </div>
        <p className="mt-5 text-center text-xs text-[#8b9388]">Access is still enforced by Supabase permissions and database policies.</p>
      </section>
    </main>
  );
}
