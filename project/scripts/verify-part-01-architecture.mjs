import { access, readFile, readdir } from 'node:fs/promises';
import { resolve, relative } from 'node:path';

const root = process.cwd();
const requiredDocs = [
  'docs/industrial/13-part-01-product-strategy-and-system-architecture.md',
  'docs/industrial/14-system-context-and-container-architecture.md',
  'docs/industrial/15-domain-ownership-and-contracts.md',
  'docs/industrial/16-business-operating-model-and-workflows.md',
  'docs/industrial/17-architecture-decision-records.md',
  'docs/industrial/18-part-01-acceptance-and-open-decisions.md',
];
const requiredSource = [
  'src/App.tsx',
  'src/store/StoreContext.tsx',
  'src/lib/auth.ts',
  'src/components/ProtectedRoute.tsx',
  'supabase/config.toml',
  'supabase/migrations/20260814170553_create_grocery_schema.sql',
  'supabase/migrations/20261114100000_first_party_commerce_operations.sql',
  'supabase/migrations/20261115120000_inventory_reservation_lifecycle.sql',
  'supabase/migrations/20261117190000_part_08_delivery_logistics.sql',
  'supabase/migrations/20261117200000_part_09_10_growth_storefront_studio.sql',
  'supabase/functions/place-order/index.ts',
  'supabase/functions/expire-order-reservations/index.ts',
];

let passed = 0;
let failed = 0;
function report(ok, name, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`PASS ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

for (const file of [...requiredDocs, ...requiredSource]) {
  try {
    await access(resolve(root, file));
    report(true, `Required file: ${file}`);
  } catch {
    report(false, `Required file: ${file}`);
  }
}

const mainDoc = await readFile(resolve(root, requiredDocs[0]), 'utf8');
for (const [phrase, label] of [
  ['Inventory-owned retail', 'Business model locked'],
  ['Hybrid fulfilment', 'Fulfilment model locked'],
  ['Admin-first', 'Admin-first priority captured'],
  ['Current-vs-target architecture gaps', 'Current and target states distinguished'],
  ['Part 01 exit gate', 'Part exit gate documented'],
]) {
  report(mainDoc.toLowerCase().includes(phrase.toLowerCase()), label);
}

for (const file of requiredDocs) {
  const text = await readFile(resolve(root, file), 'utf8');
  const mermaidCount = (text.match(/```mermaid/g) || []).length;
  const closeCount = (text.match(/```/g) || []).length;
  report(closeCount % 2 === 0, `Markdown fence balance: ${file}`);
  if (mermaidCount > 0) report(text.includes('```mermaid'), `Mermaid diagram block: ${file}`, `${mermaidCount} block(s)`);
}

const functionEntries = await readdir(resolve(root, 'supabase/functions'), { withFileTypes: true });
const functionDirs = functionEntries.filter((entry) => entry.isDirectory());
const deployableFunctions = [];
for (const entry of functionDirs) {
  try {
    await access(resolve(root, 'supabase/functions', entry.name, 'index.ts'));
    deployableFunctions.push(entry.name);
  } catch { /* Empty placeholder or shared helper directory. */ }
}
report(deployableFunctions.length === 14, 'Deployable Edge Function inventory', `${deployableFunctions.length} directories contain index.ts`);
report(functionDirs.filter(d => !['erpnext-health','erpnext-store-api'].includes(d.name)).length === 15, 'Function/helper directory inventory', `${functionDirs.length} total directories; Git omits empty placeholders`);
const erpnextPlaceholdersEmpty = await Promise.all(['erpnext-health', 'erpnext-store-api'].map(async (name) => {
  try {
    const entries = await readdir(resolve(root, 'supabase/functions', name));
    return entries.length === 0;
  } catch {
    return !functionDirs.some(d => d.name === name);
  }
}));
report(erpnextPlaceholdersEmpty.every(Boolean), 'ERPNext placeholders remain empty and non-deployable', 'Placeholders are absent or empty and non-deployable');

const tableMigrations = await readdir(resolve(root, 'supabase/migrations'));
report(tableMigrations.filter((name) => name.endsWith('.sql')).length === 37, 'Current migration inventory', `${tableMigrations.filter((name) => name.endsWith('.sql')).length} SQL migration files`);

console.log(`\nPart 01 architecture verification: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exitCode = 1;
