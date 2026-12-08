import { supabase } from '@/lib/supabase';

export async function getAuthLandingPath(_userId: string) {
  const { data, error } = await supabase.rpc('get_my_access_context');
  if (error) throw new Error('You signed in, but your account access could not be checked. Refresh and try again.');
  const context = data as { active?: boolean; permissions?: string[] } | null;
  if (!context?.active) return '/';
  const permissions = context.permissions || [];
  if (permissions.includes('admin.access')) return '/admin';
  if (permissions.includes('delivery.read_assigned')) return '/delivery';
  if (permissions.includes('system.developer_tools.access')) return '/developer';
  return '/';
}

export function getSafeReturnPath(candidate: unknown) {
  if (typeof candidate !== 'string' || !candidate.startsWith('/') || candidate.startsWith('//') || candidate.includes('\\')) {
    return '/';
  }
  return candidate;
}
