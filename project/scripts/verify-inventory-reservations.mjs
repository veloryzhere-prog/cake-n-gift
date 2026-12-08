import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const read = async (path) => readFile(new URL(path, root), 'utf8');
const migration = await read('supabase/migrations/20261115120000_inventory_reservation_lifecycle.sql');
const checkout = await read('src/pages/Checkout.tsx');
const pos = await read('src/pages/admin/AdminPOS.tsx');
const placeOrder = await read('supabase/functions/place-order/index.ts');
const expiryWorker = await read('supabase/functions/expire-order-reservations/index.ts');
const supabaseConfig = await read('supabase/config.toml');

const checks = [];
function check(name, fn) {
  fn();
  checks.push(name);
}

function functionBody(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = migration.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${escaped}\\([\\s\\S]*?\\n\\$\\$;`, 'i'));
  assert.ok(match, `Missing function ${name}`);
  return match[0];
}

function checkSqlLexicalBalance(sql) {
  assert.equal((sql.match(/\$\$/g) || []).length % 2, 0, 'Unpaired dollar-quote delimiter');
  let state = 'normal';
  let depth = 0;
  let minimumDepth = 0;
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (state === 'normal') {
      if (ch === '-' && next === '-') { state = 'line-comment'; i += 1; continue; }
      if (ch === '/' && next === '*') { state = 'block-comment'; i += 1; continue; }
      if (ch === "'") { state = 'single-quote'; continue; }
      if (ch === '"') { state = 'double-quote'; continue; }
      if (ch === '(') depth += 1;
      if (ch === ')') { depth -= 1; minimumDepth = Math.min(minimumDepth, depth); }
      continue;
    }
    if (state === 'line-comment' && ch === '\n') state = 'normal';
    else if (state === 'block-comment' && ch === '*' && next === '/') { state = 'normal'; i += 1; }
    else if (state === 'single-quote' && ch === "'" && next === "'") i += 1;
    else if (state === 'single-quote' && ch === "'") state = 'normal';
    else if (state === 'double-quote' && ch === '"' && next === '"') i += 1;
    else if (state === 'double-quote' && ch === '"') state = 'normal';
  }
  assert.ok(state === 'normal' || state === 'line-comment', `Unterminated SQL lexical state: ${state}`);
  assert.equal(depth, 0, 'Unbalanced SQL parentheses');
  assert.ok(minimumDepth >= 0, 'Unexpected closing parenthesis');
}

check('reservation/coupon/idempotency tables exist', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.order_stock_reservations/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.coupon_redemptions/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.commerce_idempotency/i);
});

check('reservation states, expiry and order-ledger retention constraints exist', () => {
  assert.match(migration, /'held', 'committed', 'released', 'expired', 'returned'/i);
  assert.match(migration, /status <> 'held' OR expires_at IS NOT NULL/i);
  assert.match(migration, /WHERE status = 'held'/i);
  assert.equal((migration.match(/order_id uuid NOT NULL REFERENCES public\.orders\(id\) ON DELETE RESTRICT/gi) || []).length, 2);
});

check('sellable stock excludes live held reservations and inactive warehouses', () => {
  const refresh = functionBody('refresh_product_sellable_stock');
  assert.match(refresh, /w\.is_active IS TRUE/i);
  assert.match(refresh, /res\.status = 'held'/i);
  assert.match(refresh, /res\.expires_at > now\(\)/i);
  assert.match(refresh, /b\.on_hand - COALESCE\(r\.held_quantity, 0\)/i);
});

check('inventory and warehouse triggers retain aggregate synchronization', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.sync_product_stock_after_inventory_change/i);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.sync_product_stock_after_warehouse_status_change/i);
  assert.match(migration, /AFTER INSERT OR UPDATE OR DELETE ON public\.order_stock_reservations/i);
});

check('checkout request hashing and early replay lookup are present', () => {
  const hash = functionBody('checkout_request_hash');
  const lookup = functionBody('lookup_checkout_order_idempotency');
  assert.match(hash, /user_id[\s\S]*address[\s\S]*items[\s\S]*coupon_id/i);
  assert.match(lookup, /auth\.role\(\) IS DISTINCT FROM 'service_role'/i);
  assert.match(lookup, /v_idem\.request_hash <> v_hash/i);
  assert.match(lookup, /RETURN v_idem\.result_payload/i);
  assert.match(lookup, /v_idem\.expires_at <= now\(\)/i);
});

check('checkout reservation function is idempotent, service-role-only and supports zero-payable orders', () => {
  const fn = functionBody('create_order_with_inventory_idempotent');
  assert.match(fn, /auth\.role\(\) IS DISTINCT FROM 'service_role'/i);
  assert.match(fn, /commerce_idempotency/i);
  assert.match(fn, /jsonb_typeof\(p_items\) IS DISTINCT FROM 'array' THEN/i);
  assert.match(fn, /FOR UPDATE/i);
  assert.match(fn, /order_stock_reservations/i);
  assert.match(fn, /interval '30 minutes'/i);
  assert.match(fn, /ON CONFLICT \(scope, idempotency_key\) DO UPDATE[\s\S]*expires_at <= now\(\)/i);
  assert.match(fn, /CASE WHEN v_total = 0 THEN 'Paid' ELSE 'Pending' END/i);
  assert.match(fn, /IF v_total > 0 AND \(v_total < p_cod_min OR v_total > p_cod_max\)/i);
  assert.match(fn, /IF v_total > 0 THEN[\s\S]*INSERT INTO public\.payment_transactions/i);
  assert.match(fn, /notifications/i);
});

check('POS consumes unreserved stock and is idempotent', () => {
  const fn = functionBody('create_pos_sale_idempotent');
  assert.match(fn, /v_role NOT IN \('admin', 'manager', 'staff', 'billing', 'developer'\)/i);
  assert.match(fn, /res\.status = 'held'/i);
  assert.match(fn, /commerce_idempotency/i);
  assert.match(fn, /jsonb_typeof\(p_items\) IS DISTINCT FROM 'array' THEN/i);
  assert.match(fn, /expires_at <= now\(\)/i);
  assert.match(fn, /ON CONFLICT \(scope, idempotency_key\) DO UPDATE[\s\S]*expires_at <= now\(\)/i);
  assert.match(fn, /p_idempotency_key/i);
});

check('legacy checkout and POS RPC signatures remain available', () => {
  assert.match(functionBody('create_order_with_inventory'), /create_order_with_inventory_idempotent/i);
  assert.match(functionBody('create_pos_sale'), /create_pos_sale_idempotent/i);
});

check('preparation commits reservations and rejects incomplete/expired coverage', () => {
  const fn = functionBody('commit_order_stock_reservations');
  assert.match(fn, /reservation coverage is incomplete/i);
  assert.match(fn, /expires_at > now\(\)/i);
  assert.match(fn, /movement_type, quantity_delta/i);
  assert.match(fn, /status = 'committed'/i);
});

check('cancellation and expiry release holds and restore committed stock once', () => {
  const fn = functionBody('release_order_inventory_and_coupon');
  assert.match(fn, /status = CASE WHEN p_expired THEN 'expired' ELSE 'released' END/i);
  assert.match(fn, /order_return/i);
  assert.match(fn, /ON CONFLICT DO NOTHING/i);
  assert.match(fn, /coupon_redemptions/i);
  assert.match(fn, /used_count = GREATEST/i);
});

check('customer cancellation and admin transitions call integrated release/commit', () => {
  const cancel = functionBody('cancel_order_and_restore_inventory');
  const transition = functionBody('transition_order_status');
  assert.match(cancel, /release_order_inventory_and_coupon/i);
  assert.match(transition, /commit_order_stock_reservations/i);
  assert.match(transition, /release_order_inventory_and_coupon/i);
  assert.match(transition, /reservation has expired/i);
});

check('reservation expiry worker uses bounded batches and row-level skip locking', () => {
  const fn = functionBody('expire_stale_order_reservations');
  assert.match(fn, /auth\.role\(\) IS DISTINCT FROM 'service_role'/i);
  assert.match(fn, /FOR UPDATE OF o SKIP LOCKED/i);
  assert.match(fn, /LIMIT p_limit/i);
  assert.match(fn, /DELETE FROM public\.commerce_idempotency/i);
  assert.match(fn, /release_order_inventory_and_coupon/i);
});

check('stock adjustments and transfers protect reserved units', () => {
  const adjust = functionBody('apply_inventory_adjustment');
  const transfer = functionBody('transfer_inventory');
  assert.match(adjust, /status = 'held' AND expires_at > now\(\)/i);
  assert.match(adjust, /reduce stock below the % units reserved/i);
  assert.match(transfer, /unreserved units/i);
  assert.match(transfer, /v_source_available < p_quantity/i);
});

check('checkout edge passes a stable idempotency key and uses new RPC', () => {
  assert.match(placeOrder, /Idempotency-Key/i);
  assert.match(placeOrder, /lookup_checkout_order_idempotency/i);
  assert.match(placeOrder, /create_order_with_inventory_idempotent/i);
  assert.match(placeOrder, /create_order_with_inventory_idempotent/i);
  assert.match(placeOrder, /p_idempotency_key: idempotencyKey/i);
  assert.match(placeOrder, /Access-Control-Allow-Headers[\s\S]*Apikey, Idempotency-Key/i);
  assert.doesNotMatch(placeOrder, /from\("notifications"\)\.insert/i);
});

check('checkout and POS clients retain request keys across identical retries', () => {
  assert.match(checkout, /getIdempotencyKey\('checkout'/i);
  assert.match(checkout, /customer_id: userId/i);
  assert.match(checkout, /Idempotency-Key/i);
  assert.match(checkout, /clearIdempotencyKey\('checkout'/i);
  assert.match(pos, /getIdempotencyKey\('pos'/i);
  assert.match(pos, /actor_id: userId/i);
  assert.match(pos, /create_pos_sale_idempotent/i);
  assert.match(pos, /p_idempotency_key: idempotencyKey/i);
  assert.match(pos, /clearIdempotencyKey\('pos'/i);
});

check('expiry worker is secret protected and JWT verification is intentionally disabled', () => {
  assert.match(expiryWorker, /ORDER_RESERVATION_CRON_SECRET/i);
  assert.match(expiryWorker, /x-cron-secret/i);
  assert.match(expiryWorker, /constantTimeEqual/i);
  assert.match(expiryWorker, /parseJsonObject\(request, 4096, \{ allowEmpty: true \}\)/i);
  assert.match(expiryWorker, /parsed\.message, parsed\.status, parsed\.code/i);
  assert.match(expiryWorker, /expire_stale_order_reservations/i);
  assert.match(supabaseConfig, /\[functions\.expire-order-reservations\]\s*verify_jwt = false/i);
});

check('migration has no duplicated SELECT token from edit regressions', () => {
  assert.doesNotMatch(migration, /SELECT\s+sum\([^\n]+\)\s*SELECT\s+sum\(/i);
});

check('SQL lexical balance', () => checkSqlLexicalBalance(migration));

console.log(`Inventory reservation static contract checks passed: ${checks.length}/${checks.length}`);
console.log(checks.map((item, index) => `${index + 1}. ${item}`).join('\n'));
console.log('LIMITATION: static source checks are not PostgreSQL execution, concurrency testing, Deno execution or live Supabase verification.');
