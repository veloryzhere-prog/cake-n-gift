import assert from 'node:assert/strict';
import { parseProductCsv, productCsvTemplate } from '../src/lib/productCsv.ts';

const category = { id: 'category-fruits', name: 'Fruits', slug: 'fruits', icon: null, image: null, sort_order: 10, is_active: true };
const existing = [{ id: 'existing', name: 'Existing', sku: 'EX-1', barcode: '890000000099' }];
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`PASS ${name}`); };

check('template parses into one valid draft row', () => {
  const result = parseProductCsv(productCsvTemplate(), [category], []);
  assert.equal(result.fatalError, null);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].errors.length, 0);
  assert.equal(result.rows[0].values.catalogue_status, 'draft');
});

check('quoted commas, escaped quotes and embedded newlines are preserved', () => {
  const csv = 'Name,Category,SKU,Barcode,Selling Price,MRP,Description,Status\r\n"Fresh, Gold ""Select"" Apples",Fruits,APL-1,890000000001,50,60,"First line\nSecond line",published';
  const result = parseProductCsv(csv, [category], []);
  assert.equal(result.rows[0].errors.length, 0);
  assert.equal(result.rows[0].values.name, 'Fresh, Gold "Select" Apples');
  assert.equal(result.rows[0].values.description, 'First line\nSecond line');
  assert.equal(result.rows[0].values.catalogue_status, 'published');
});

check('existing SKU and barcode duplicates are rejected case-insensitively', () => {
  const csv = 'Name,SKU,Barcode,Selling Price,MRP\nItem A,ex-1,890000000099,20,25';
  const result = parseProductCsv(csv, [category], existing);
  assert.equal(result.rows[0].values, null);
  assert.match(result.rows[0].errors.join(' '), /SKU/);
  assert.match(result.rows[0].errors.join(' '), /Barcode/);
});

check('duplicates within the same import file are rejected', () => {
  const csv = 'Name,SKU,Barcode,Selling Price,MRP\nItem A,SKU-1,BC-1,20,25\nItem B,sku-1,bc-1,22,28';
  const result = parseProductCsv(csv, [category], []);
  assert.equal(result.rows[0].errors.length, 0);
  assert.match(result.rows[1].errors.join(' '), /SKU/);
  assert.match(result.rows[1].errors.join(' '), /Barcode/);
});

check('stock columns are rejected to protect the inventory movement ledger', () => {
  const csv = 'Name,Selling Price,MRP,Stock\nItem A,20,25,100';
  const result = parseProductCsv(csv, [category], []);
  assert.match(result.rows[0].errors.join(' '), /Stock columns are not imported/);
});

check('image URLs must use HTTPS', () => {
  const csv = 'Name,Selling Price,MRP,Image URL\nItem A,20,25,http://example.com/item.jpg';
  const result = parseProductCsv(csv, [category], []);
  assert.match(result.rows[0].errors.join(' '), /HTTPS/);
});

check('unknown category names produce row-level feedback', () => {
  const csv = 'Name,Category,Selling Price,MRP\nItem A,Not Real,20,25';
  const result = parseProductCsv(csv, [category], []);
  assert.match(result.rows[0].errors.join(' '), /does not exist/);
});

check('MRP below selling price is rejected', () => {
  const result = parseProductCsv('Name,Selling Price,MRP\nItem A,30,20', [category], []);
  assert.match(result.rows[0].errors.join(' '), /MRP must be at least/);
});

check('archived lifecycle state survives an export/import cycle', () => {
  const result = parseProductCsv('Name,Selling Price,MRP,Status\nOld Item,20,25,archived', [category], []);
  assert.equal(result.rows[0].values.catalogue_status, 'archived');
});

check('malformed quote returns a fatal file-level error', () => {
  const result = parseProductCsv('Name,Selling Price,MRP\n"Broken,20,25', [category], []);
  assert.match(result.fatalError, /unclosed quoted cell/);
});

check('row count is capped at 500', () => {
  const rows = Array.from({ length: 501 }, (_, index) => `Item ${index + 1},20,25`).join('\n');
  const result = parseProductCsv(`Name,Selling Price,MRP\n${rows}`, [category], []);
  assert.match(result.fatalError, /500 product rows/);
});

check('cell size is bounded', () => {
  const result = parseProductCsv(`Name,Selling Price,MRP,Description\nItem A,20,25,${'x'.repeat(5001)}`, [category], []);
  assert.match(result.fatalError, /cell exceeds/);
});

check('headers and data are parsed without a byte-order mark', () => {
  const result = parseProductCsv('\uFEFFName,Selling Price,MRP\nItem A,20,25', [category], []);
  assert.equal(result.rows[0].errors.length, 0);
});

console.log(`\nProduct CSV tests: ${passed} passed.`);
