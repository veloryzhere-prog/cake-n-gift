import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const checks = [];
const check = (label, condition) => {
  checks.push({ label, passed: Boolean(condition) });
  console.log(`${condition ? 'PASS' : 'FAIL'} ${label}`);
};

const app = read('src/App.tsx');
const guard = read('src/components/ProtectedRoute.tsx');
const store = read('src/store/StoreContext.tsx');
const authHydration = store.slice(store.indexOf('const hydrateAuthState'), store.indexOf('const { data: sub }')); 
const login = read('src/pages/admin/AdminLogin.tsx');
const functionCode = read('supabase/functions/admin-auth/index.ts');
const guide = read('../ADMIN_SETUP_GUIDE.md');
const wrangler = JSON.parse(read('../wrangler.jsonc'));
const vercel = JSON.parse(read('vercel.json'));
const rbacMigration = read('supabase/migrations/20261116100000_staff_rbac_and_access_control.sql');

check('Admin route and separate admin login route are registered', app.includes('path="/admin"') && app.includes('path="/admin/login"'));
check('Admin route authorization still requires admin.access', app.includes('requiredPermission="admin.access"'));
check('RBAC lookup failures are stored as a visible access error', store.includes('setAccessError(') && store.includes('get_my_access_context'));
check('Access hydration releases the protected route before wishlist loading completes', authHydration.includes('finally') && authHydration.indexOf('setAuthReady(true);') < authHydration.indexOf(".from('wishlist')"));
check('ProtectedRoute reports RBAC failures rather than silently redirecting to the storefront', guard.includes('Admin access could not be verified') && !guard.includes('return <Navigate to="/"'));
check('ProtectedRoute provides an explicit retry action', guard.includes('refreshAccessContext()') && guard.includes('Retry access check'));
check('Admin login invokes the server-side admin-auth Edge Function', login.includes("functions.invoke('admin-auth'"));
check('Edge Function requires server-side admin secrets and service credentials', functionCode.includes('ADMIN_ACCESS_CODE') && functionCode.includes('ADMIN_EMAIL') && functionCode.includes('SUPABASE_SERVICE_ROLE_KEY'));
check('RBAC migration defines the access context RPC', rbacMigration.includes('CREATE OR REPLACE FUNCTION public.get_my_access_context()'));
check('Cloudflare Workers history fallback exists without conflicting redirects', !existsSync(resolve(root,'public/_redirects')) && wrangler.assets?.not_found_handling === 'single-page-application' && wrangler.assets?.directory === './project/dist');
check('Vercel history fallback exists', Array.isArray(vercel.rewrites) && vercel.rewrites.some((item) => item.destination === '/index.html'));
check('Admin setup guide documents the current code-entry flow and Edge Function secrets', guide.includes('/admin/login') && guide.includes('ADMIN_ACCESS_CODE') && guide.includes('admin-auth'));

const failed = checks.filter((item) => !item.passed);
console.log(`\nAdmin entry reliability: ${checks.length - failed.length}/${checks.length} checks passed.`);
if (failed.length) process.exitCode = 1;
