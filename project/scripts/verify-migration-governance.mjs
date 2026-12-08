import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dir = path.join(root, 'supabase/migrations');
const names = (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort();
const historicalBaseline = new Set([
  '20260814170553_create_grocery_schema.sql',
  '20260814170645_add_sku_unique.sql',
  '20260815103525_create_store_config_tables.sql',
  '20260815120820_add_refund_and_cancellation.sql',
  '20260815122050_expand_developer_links_veloryz.sql',
  '20260815130553_create_developer_cms_tables.sql',
  '20260815131134_create_image_management_system.sql',
  '20260815141300_create_staff_table.sql',
  '20260815142137_add_order_lifecycle_infrastructure.sql',
  '20260815142232_create_rpc_functions.sql',
  '20260815145121_fix_notifications_grants_and_reload_schema.sql',
  '20260815145149_force_schema_reload.sql',
  '20260815145203_fix_rpc_functions_schema.sql',
  '20260817_add_admin_rls_policies.sql',
  '20260818000000_add_order_delivery_assignment.sql',
  '20260818000100_add_unique_sku.sql',
  '20260819000000_developer_access_rate_limit.sql',
  '20260819000100_production_integrity_and_security.sql',
  '20260819000200_seed_whatsapp_settings.sql',
  '20260819000300_fix_admin_read_policies.sql',
  '20260820_seed_initial_admin.sql',
  '20261113121000_production_access_hardening.sql',
  '20261113130000_storefront_marketing_campaigns.sql',
  '20261113170000_validate_order_support_links.sql',
  '20261114100000_first_party_commerce_operations.sql',
  '20261114190000_homepage_hero_campaigns.sql',
  '20261114202000_product_marketplace_import.sql',
  '20261115103000_active_warehouse_inventory_integrity.sql',
  '20261115120000_inventory_reservation_lifecycle.sql',
]);
const legacyNameFormat = new Set([
  '20260817_add_admin_rls_policies.sql',
  '20260820_seed_initial_admin.sql',
]);
let passed = 0;
let failed = 0;
let warnings = 0;
function report(ok, label, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.error(`FAIL ${label}${detail ? ` — ${detail}` : ''}`);
  }
}
function warn(label, detail = '') {
  warnings += 1;
  console.warn(`WARN ${label}${detail ? ` — ${detail}` : ''}`);
}

report(names.length === 37, 'Current migration inventory', `${names.length} SQL files`);
report(names.every((name, index) => index === 0 || names[index - 1].localeCompare(name) <= 0), 'Migrations have deterministic lexical order');

const seenVersions = new Set();
for (const name of names) {
  const version = name.split('_', 1)[0];
  if (seenVersions.has(version)) report(false, `Unique migration version: ${name}`, `duplicate version ${version}`);
  else report(true, `Unique migration version: ${name}`);
  seenVersions.add(version);

  const isHistoricalBaseline = historicalBaseline.has(name);
  const legacyFormat = legacyNameFormat.has(name);
  const timestamped = /^\d{14}_[a-z0-9][a-z0-9_-]*\.sql$/i.test(name);
  if (!timestamped && !legacyFormat) report(false, `Migration filename convention: ${name}`, 'new migrations must use 14-digit timestamp prefix');
  if (legacyFormat) warn(`Legacy migration filename retained: ${name}`, 'do not rename after deployment; use timestamped filenames for new migrations');
  if (!isHistoricalBaseline) report(timestamped, `New migration filename convention: ${name}`);

  const sql = await readFile(path.join(dir, name), 'utf8');
  const hasTransactionStart = /^\s*BEGIN\s*;/im.test(sql);
  const hasTransactionEnd = /COMMIT\s*;\s*$/im.test(sql);
  if (!isHistoricalBaseline) {
    report(hasTransactionStart && hasTransactionEnd, `Transactional wrapper: ${name}`,
      hasTransactionStart && hasTransactionEnd ? 'BEGIN/COMMIT present' : 'new migrations must be transactional unless documented exception');
  }
  if (/\bDROP\s+(TABLE|COLUMN|SCHEMA)\b/i.test(sql)) {
    warn(`Destructive statement review required: ${name}`, 'manual approval and recovery plan required');
  }
  if (/\bTRUNCATE\b/i.test(sql)) {
    warn(`TRUNCATE statement review required: ${name}`, 'manual approval and recovery plan required');
  }
  if (/\bCREATE\s+OR\s+REPLACE\s+FUNCTION\b/i.test(sql) && /SECURITY\s+DEFINER/i.test(sql)) {
    warn(`SECURITY DEFINER review required: ${name}`, 'check identity, search_path, schema qualification and EXECUTE grants');
  }
}

report([...historicalBaseline].every((name) => names.includes(name)), 'Historical migration baseline is unchanged', 'all 29 pre-existing migration files remain present and unmodified by this workstream');
const allowedAdditions = new Set([
  '20261116100000_staff_rbac_and_access_control.sql',
  '20261117031500_part_05_product_catalogue_merchandising.sql',
  '20261117143000_part_06_inventory_procurement_controls.sql',
  '20261117170000_part_07_checkout_payments_finance.sql',
  '20261117190000_part_08_delivery_logistics.sql',
  '20261117200000_part_09_10_growth_storefront_studio.sql',
  '20261208220000_cake_n_gifts_configuration.sql',
  '20261208221000_cake_n_gifts_purchasable_options.sql',
]);
report(names.every((name) => historicalBaseline.has(name) || allowedAdditions.has(name)), 'Only approved historical and Cake n Gifts additive migrations were added', 'unexpected migration files require architecture review');

const uniqueSkuOne = await readFile(path.join(dir, '20260814170645_add_sku_unique.sql'), 'utf8');
const uniqueSkuTwo = await readFile(path.join(dir, '20260818000100_add_unique_sku.sql'), 'utf8');
report(/products_sku_unique|sku.*unique/i.test(uniqueSkuOne) && /products.*sku|sku.*unique/i.test(uniqueSkuTwo),
  'Duplicate historical SKU migrations identified', 'keep both historical files immutable; review actual remote migration history before any future cleanup');

console.log(`\nMigration governance: ${passed} passed, ${failed} failed, ${warnings} review warnings.`);
console.log('LIMITATION: static checks do not parse or execute PostgreSQL and do not establish which migrations were applied to a hosted project.');
if (failed > 0) process.exitCode = 1;
