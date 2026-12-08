import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const base = path.join(root, 'supabase/functions');
const files = [];
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) await walk(fullPath);
    else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) files.push(fullPath);
  }
}
await walk(base);
files.sort();
let passed = 0;
let failed = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--check', file], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status === 0) {
    passed += 1;
    console.log(`PASS ${path.relative(root, file)}`);
  } else {
    failed += 1;
    console.error(`FAIL ${path.relative(root, file)}`);
    if (result.stdout) console.error(result.stdout.trim());
    if (result.stderr) console.error(result.stderr.trim());
  }
}
console.log(`\nEdge TypeScript syntax: ${passed} passed, ${failed} failed (${files.length} files).`);
console.log('LIMITATION: syntax-only validation does not typecheck Deno globals, resolve remote/npm imports, execute functions or verify Supabase runtime behaviour.');
if (failed > 0) process.exitCode = 1;
