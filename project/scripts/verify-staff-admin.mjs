import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const staffPage = fs.readFileSync(path.join(root, 'src/pages/admin/AdminStaff.tsx'), 'utf8');
const appRoutes = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const createStaff = fs.readFileSync(path.join(root, 'supabase/functions/create-staff/index.ts'), 'utf8');
const checks = [
  ['staff directory uses the guarded staff-access RPC and maps legacy_role into the existing UI model', /rpc\('admin_list_staff_access'\)/.test(staffPage) && /legacy_role, \.\.\.member/.test(staffPage)],
  ['staff search covers name, email, phone and vehicle', /member\.full_name, member\.email, member\.phone \|\| '', member\.vehicle \|\| ''/.test(staffPage)],
  ['role and status filters are implemented', /roleFilter/.test(staffPage) && /statusFilter/.test(staffPage)],
  ['directory pagination is bounded', /PAGE_SIZE = 12/.test(staffPage) && /pageCount/.test(staffPage)],
  ['CSV export mitigates spreadsheet formula injection', /\[=\+@\\-\]/.test(staffPage) && /replace\(\/"\/g/.test(staffPage)],
  ['current account cannot deactivate itself', /member\.id === userId/.test(staffPage)],
  ['legacy administrator accounts are guarded in the staff UI', /member\.role === 'admin'/.test(staffPage)],
  ['status updates use audited database RBAC RPC', /rpc\('admin_set_staff_active'/.test(staffPage)],
  ['staff status result is checked before local state changes', /result\?\.success/.test(staffPage) && /setStaff\(\(current\)/.test(staffPage)],
  ['creation retains the existing create-staff Edge Function contract', /functions\.invoke\('create-staff'/.test(staffPage)],
  ['staff activation/deactivation permission is checked by the RPC', /public\.has_permission\('staff\.manage'\)/.test(fs.readFileSync(path.join(root, 'supabase/migrations/20261116100000_staff_rbac_and_access_control.sql'), 'utf8'))],
  ['admin route uses database-backed admin.access permission', /requiredPermission=\"admin\.access\"/.test(appRoutes)],
  ['staff creation validates caller authorization with staff.invite', /hasPermission\(userClient, \"staff\.invite\"\)/.test(createStaff)],
  ['staff account creation keeps service credentials server-side', /SUPABASE_SERVICE_ROLE_KEY/.test(createStaff) && !/VITE_SUPABASE_SERVICE_ROLE_KEY/.test(staffPage)],
];

let failed = 0;
for (const [name, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`);
  if (!passed) failed++;
}
if (failed) {
  console.error(`Staff admin static checks failed: ${failed}/${checks.length}`);
  process.exit(1);
}
console.log(`Staff admin static checks passed: ${checks.length}/${checks.length}`);
console.log('LIMITATION: these source checks do not replace browser, database RLS, or live Edge Function testing.');
