import { access, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const docs = [
  'docs/industrial/21-part-02-database-backend-foundation-index.md',
  'docs/industrial/22-database-governance-and-schema-inventory.md',
  'docs/industrial/23-edge-function-and-api-contracts.md',
  'docs/industrial/24-data-access-security-and-function-governance.md',
  'docs/industrial/25-environment-integration-and-background-jobs.md',
  'docs/industrial/26-part-02-acceptance-and-open-blockers.md',
  'docs/industrial/27-part-02-delivery-and-verification.md',
];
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

for (const doc of docs) {
  try {
    await access(path.join(root, doc));
    report(true, `Required Part 02 document: ${doc}`);
    const body = await readFile(path.join(root, doc), 'utf8');
    report((body.match(/```/g) ?? []).length % 2 === 0, `Markdown fence balance: ${doc}`);
  } catch {
    report(false, `Required Part 02 document: ${doc}`);
  }
}

const index = await readFile(path.join(root, docs[0]), 'utf8');
for (const phrase of [
  '29 SQL migration files',
  'shared Edge Function HTTP contracts',
  'No SQL migration was added',
  'PostgreSQL and Edge Runtime verification pending',
]) {
  report(index.toLowerCase().includes(phrase.toLowerCase()), `Part 02 scope statement: ${phrase}`);
}

const config = await readFile(path.join(root, 'supabase/config.toml'), 'utf8');
report(!config.includes('./supabase/deno.json'), 'Incorrect nested developer-auth import map removed');
report((config.match(/import_map\s*=\s*"\.\/deno\.json"/g) ?? []).length === 14, 'All deployable Edge Functions use shared import map');

const envExample = await readFile(path.join(root, '.env.example'), 'utf8');
report(envExample.includes('APP_ORIGINS') && envExample.includes('never use VITE_'), 'Server-only integration secret boundary documented');

console.log(`\nPart 02 document/source verification: ${passed} passed, ${failed} failed.`);
console.log('LIMITATION: this checks documentation and source anchors only; it does not establish PostgreSQL or Edge Runtime execution.');
if (failed > 0) process.exitCode = 1;
