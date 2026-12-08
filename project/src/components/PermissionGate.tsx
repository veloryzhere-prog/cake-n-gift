import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useStore } from '@/store/StoreContext';

export default function PermissionGate({ permission, anyPermission, children }: { permission?: string; anyPermission?: string[]; children: ReactNode }) {
  const { hasPermission } = useStore();
  const allowed = permission ? hasPermission(permission) : (anyPermission || []).some(hasPermission);
  if (allowed) return <>{children}</>;

  return (
    <div className="mx-auto flex min-h-[48vh] max-w-xl flex-col items-center justify-center rounded-2xl border border-[#e5e8df] bg-white p-8 text-center shadow-sm">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700"><ShieldAlert size={22} /></div>
      <h1 className="mt-4 text-lg font-semibold text-[#253126]">Access not included in your role</h1>
      <p className="mt-2 max-w-sm text-sm leading-6 text-[#747d70]">Your account does not have the permission required for this workspace. Ask an owner or authorized administrator to review your access.</p>
      <Link to="/admin" className="mt-5 rounded-xl bg-[#263326] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3c4d3b]">Return to overview</Link>
    </div>
  );
}
