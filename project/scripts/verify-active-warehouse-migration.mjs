import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const migrationPath = new URL('../supabase/migrations/20261115103000_active_warehouse_inventory_integrity.sql', import.meta.url);
const sql = await readFile(migrationPath, 'utf8');

function functionSource(name) {
  const pattern = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`, 'i');
  const match = sql.match(pattern);
  assert.ok(match, `Missing function definition: ${name}`);
  return match[0];
}

const expectedFunctions = [
  'enforce_active_warehouse_product_stock',
  'sync_product_stock_after_inventory_change',
  'sync_product_stock_after_warehouse_status_change',
  'create_order_with_inventory',
  'create_pos_sale',
];
const declaredFunctions = [...sql.matchAll(/CREATE OR REPLACE FUNCTION\s+public\.([a-z_]+)\s*\(/gi)]
  .map((match) => match[1]);
assert.deepEqual([...declaredFunctions].sort(), [...expectedFunctions].sort(), 'Migration function inventory changed unexpectedly');

for (const name of ['create_order_with_inventory', 'create_pos_sale']) {
  const source = functionSource(name);
  assert.ok(
    (source.match(/JOIN public\.warehouses w ON w\.id = b\.warehouse_id AND w\.is_active/gi) || []).length >= 2,
    `${name} must validate and lock active-warehouse stock`,
  );
  assert.match(source, /WHERE b\.product_id = v_product\.id\s+AND w\.is_active/i, `${name} allocation must exclude inactive warehouses`);
  assert.match(source, /FOR UPDATE OF b/i, `${name} must lock selected inventory balances`);
  assert.match(source, /v_item\.product_id IS NULL OR v_item\.quantity IS NULL/i, `${name} must reject null product/quantity lines`);
}

assert.match(sql, /BEFORE INSERT OR UPDATE OF stock ON public\.products/i, 'Product stock compatibility trigger is missing');
assert.match(sql, /AFTER INSERT OR UPDATE OR DELETE ON public\.inventory_balances/i, 'Inventory balance synchronization trigger is missing');
assert.match(sql, /AFTER UPDATE OF is_active ON public\.warehouses/i, 'Warehouse activation synchronization trigger is missing');
assert.match(sql, /REVOKE ALL ON FUNCTION public\.create_order_with_inventory[\s\S]*?FROM PUBLIC, anon, authenticated;/i, 'Order RPC execute privileges must be explicitly reset');
assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.create_order_with_inventory[\s\S]*?TO service_role;/i, 'Order RPC must remain service-role only');
assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.create_pos_sale[\s\S]*?TO authenticated;/i, 'POS RPC must remain available to authenticated staff subject to its internal role check');

// Basic lexical guard: balanced dollar-quote delimiters and parentheses outside
// comments and ordinary quoted strings. This is not a PostgreSQL parser.
assert.equal((sql.match(/\$\$/g) || []).length % 2, 0, 'Unpaired dollar-quote delimiter');
let state = 'normal';
let depth = 0;
let minimumDepth = 0;
for (let index = 0; index < sql.length; index += 1) {
  const current = sql[index];
  const next = sql[index + 1];
  if (state === 'normal') {
    if (current === '-' && next === '-') { state = 'line-comment'; index += 1; continue; }
    if (current === '/' && next === '*') { state = 'block-comment'; index += 1; continue; }
    if (current === "'") { state = 'single-quote'; continue; }
    if (current === '"') { state = 'double-quote'; continue; }
    if (current === '(') depth += 1;
    if (current === ')') { depth -= 1; minimumDepth = Math.min(minimumDepth, depth); }
    continue;
  }
  if (state === 'line-comment' && current === '\n') state = 'normal';
  else if (state === 'block-comment' && current === '*' && next === '/') { state = 'normal'; index += 1; }
  else if (state === 'single-quote' && current === "'" && next === "'") index += 1;
  else if (state === 'single-quote' && current === "'") state = 'normal';
  else if (state === 'double-quote' && current === '"' && next === '"') index += 1;
  else if (state === 'double-quote' && current === '"') state = 'normal';
}
assert.ok(state === 'normal' || state === 'line-comment', `Unterminated SQL lexical state: ${state}`);
assert.equal(depth, 0, 'Unbalanced SQL parentheses');
assert.ok(minimumDepth >= 0, 'Unexpected closing parenthesis');

console.log(`Active-warehouse migration static checks passed (${expectedFunctions.length} functions, trigger contracts, RPC permissions, lexical checks).`);
console.log('Note: this is a static contract check, not PostgreSQL execution or a live Supabase integration test.');
