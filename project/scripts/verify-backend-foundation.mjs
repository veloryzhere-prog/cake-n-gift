import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const config = await readFile(path.join(root, 'supabase/config.toml'), 'utf8');
const denoConfig = JSON.parse(await readFile(path.join(root, 'supabase/deno.json'), 'utf8'));
const denoLock = JSON.parse(await readFile(path.join(root, 'supabase/deno.lock'), 'utf8'));
const sharedHttp = await readFile(path.join(root, 'supabase/functions/_shared/http.ts'), 'utf8');
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const deployable = [];
const entries = await readdir(path.join(root, 'supabase/functions'), { withFileTypes: true });
for (const entry of entries.filter((entry) => entry.isDirectory())) {
  try {
    await access(path.join(root, 'supabase/functions', entry.name, 'index.ts'));
    deployable.push(entry.name);
  } catch { /* Empty placeholder/helper directory. */ }
}

let passed = 0;
let failed = 0;
function report(ok, label, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.error(`FAIL ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

report(deployable.length === 14, 'Deployable Edge Function inventory', `${deployable.length} functions`);
report(Boolean(denoConfig.imports?.['@supabase/supabase-js']), 'Shared Edge Function Supabase import mapping');
const pinned = denoConfig.imports?.['@supabase/supabase-js']?.match(/@([0-9]+\.[0-9]+\.[0-9]+)$/)?.[1];
report(Boolean(pinned) && denoLock.specifiers?.[`npm:@supabase/supabase-js@${pinned}`] === pinned,
  'Deno import map and lockfile version match', pinned || 'unresolved pin');

for (const name of deployable) {
  const block = config.match(new RegExp(`\\[functions\\.${name}\\]([\\s\\S]*?)(?=\\n\\[|$)`));
  report(Boolean(block) && /import_map\s*=\s*"\.\/deno\.json"/.test(block?.[1] ?? ''),
    `Function import map: ${name}`, 'shared pinned SDK import map');
  const source = await readFile(path.join(root, 'supabase/functions', name, 'index.ts'), 'utf8');
  report(!/from\s+["']https:\/\/esm\.sh\/@supabase\/supabase-js@2/.test(source),
    `Pinned SDK import used: ${name}`);
}

report(sharedHttp.includes('export function jsonResponse') && sharedHttp.includes('export function errorResponse'), 'Shared JSON and error response helpers');
report(sharedHttp.includes('X-Request-ID') && sharedHttp.includes('request_id'), 'Request correlation contract');
report(sharedHttp.includes('export async function parseJsonObject') && sharedHttp.includes('BODY_TOO_LARGE'), 'Bounded JSON body parser');
report(sharedHttp.includes('export function parseAllowedOrigins') && sharedHttp.includes('APP_ORIGINS'), 'Origin allow-list parser');

const whatsapp = await readFile(path.join(root, 'supabase/functions/send-whatsapp/index.ts'), 'utf8');
const permissionsHelper = await readFile(path.join(root, 'supabase/functions/_shared/permissions.ts'), 'utf8');
const rbacMigration = await readFile(path.join(root, 'supabase/migrations/20261116100000_staff_rbac_and_access_control.sql'), 'utf8');
const expiry = await readFile(path.join(root, 'supabase/functions/expire-order-reservations/index.ts'), 'utf8');
report(whatsapp.includes('../_shared/http.ts') && whatsapp.includes('parseJsonObject') && whatsapp.includes('APP_ORIGINS'),
  'WhatsApp function adopts shared HTTP contract and origin allow-list');
report(whatsapp.includes('getUser(accessToken)') && whatsapp.includes('hasPermission(authClient, \"notifications.send\")') && permissionsHelper.includes(".rpc('has_permission'") && rbacMigration.includes('IF NOT COALESCE(v_active, false) THEN') && whatsapp.includes('WHATSAPP_PROVIDER_TOKEN'),
  'WhatsApp authentication, database-backed active-staff permission and server-only provider secret retained');
report(expiry.includes('../_shared/http.ts') && expiry.includes('ORDER_RESERVATION_CRON_SECRET') && expiry.includes('constantTimeEqual'),
  'Reservation expiry worker adopts shared HTTP contract and constant-time secret check');
report(expiry.includes('requestedLimit > 500') && expiry.includes('expire_stale_order_reservations'),
  'Reservation worker keeps bounded batch and existing RPC contract');

const packageScripts = packageJson.scripts ?? {};
report(packageScripts['verify:migrations'] === 'node scripts/verify-migration-governance.mjs', 'Migration governance command registered');
report(packageScripts['verify:backend-foundation'] === 'node scripts/verify-backend-foundation.mjs', 'Backend foundation command registered');

console.log(`\nBackend foundation verification: ${passed} passed, ${failed} failed.`);
console.log('LIMITATION: these are static source/configuration checks; they do not run Deno, deploy Edge Functions, connect to Supabase or execute PostgreSQL.');
if (failed > 0) process.exitCode = 1;
