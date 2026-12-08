import type { Category, CatalogueStatus, Product } from '@/lib/types';

export type ProductCsvDraft = {
  name: string;
  brand: string | null;
  category_id: string | null;
  sku: string | null;
  barcode: string | null;
  unit: string | null;
  price: number;
  mrp: number;
  cost_price: number;
  description: string | null;
  image: string | null;
  is_bestseller: boolean;
  catalogue_status: CatalogueStatus;
  seo_title: string | null;
  seo_description: string | null;
  search_keywords: string[];
};

export type ProductCsvRow = {
  line: number;
  values: ProductCsvDraft | null;
  errors: string[];
};

export type ProductCsvParseResult = {
  rows: ProductCsvRow[];
  headers: string[];
  fatalError: string | null;
};

const MAX_ROWS = 500;
const MAX_COLUMNS = 30;
const MAX_CELL_LENGTH = 5000;

function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell.replace(/\r$/, ''));
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
    if (cell.length > MAX_CELL_LENGTH) throw new Error(`A CSV cell exceeds ${MAX_CELL_LENGTH} characters.`);
  }

  if (quoted) throw new Error('The CSV contains an unclosed quoted cell.');
  row.push(cell.replace(/\r$/, ''));
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}

function normalizeHeader(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
}

function valueAt(record: string[], indexes: Map<string, number>, ...keys: string[]) {
  for (const key of keys) {
    const index = indexes.get(key);
    if (index !== undefined) return (record[index] || '').trim();
  }
  return '';
}

function parseMoney(value: string, label: string, errors: string[], required = false) {
  if (!value && !required) return 0;
  const parsed = Number(value.replace(/[₹,$\s]/g, ''));
  if (!Number.isFinite(parsed) || parsed < 0 || (required && parsed <= 0)) {
    errors.push(`${label} must be ${required ? 'greater than zero' : 'zero or greater'}.`);
    return 0;
  }
  return Math.round(parsed * 100) / 100;
}

function parseBoolean(value: string) {
  return ['true', 'yes', '1', 'y'].includes(value.trim().toLowerCase());
}

export function parseProductCsv(
  text: string,
  categories: Category[],
  existingProducts: Product[],
): ProductCsvParseResult {
  let records: string[][];
  try {
    records = splitCsv(text);
  } catch (error) {
    return { rows: [], headers: [], fatalError: error instanceof Error ? error.message : 'Could not read CSV.' };
  }
  if (records.length < 2) return { rows: [], headers: [], fatalError: 'Add a header row and at least one product row.' };
  if (records.length - 1 > MAX_ROWS) return { rows: [], headers: [], fatalError: `Import is limited to ${MAX_ROWS} product rows per file.` };

  const headers = records[0].map(normalizeHeader);
  if (headers.length > MAX_COLUMNS) return { rows: [], headers, fatalError: `The CSV has more than ${MAX_COLUMNS} columns.` };
  const indexes = new Map<string, number>();
  headers.forEach((header, index) => indexes.set(header, index));
  const required = ['name'];
  const missing = required.filter((header) => !indexes.has(header));
  if (!indexes.has('price') && !indexes.has('selling_price')) missing.push('selling_price');
  if (!indexes.has('mrp')) missing.push('mrp');
  if (missing.length) return { rows: [], headers, fatalError: `Missing required column(s): ${missing.join(', ')}.` };

  const categoryByName = new Map(categories.map((category) => [category.name.trim().toLowerCase(), category.id]));
  const usedSkus = new Set(existingProducts.map((product) => product.sku?.trim().toLowerCase()).filter(Boolean) as string[]);
  const usedBarcodes = new Set(existingProducts.map((product) => product.barcode?.trim().toLowerCase()).filter(Boolean) as string[]);
  const rows: ProductCsvRow[] = [];

  records.slice(1).forEach((record, index) => {
    const errors: string[] = [];
    const name = valueAt(record, indexes, 'name', 'product_name');
    if (!name) errors.push('Product name is required.');
    const price = parseMoney(valueAt(record, indexes, 'selling_price', 'price'), 'Selling price', errors, true);
    const mrp = parseMoney(valueAt(record, indexes, 'mrp'), 'MRP', errors, true);
    const costPrice = parseMoney(valueAt(record, indexes, 'cost_price'), 'Cost price', errors);
    if (mrp > 0 && price > mrp) errors.push('MRP must be at least the selling price.');

    const categoryName = valueAt(record, indexes, 'category', 'category_name');
    const categoryId = categoryName ? categoryByName.get(categoryName.toLowerCase()) : null;
    if (categoryName && !categoryId) errors.push(`Category “${categoryName}” does not exist. Create it before importing.`);

    const sku = valueAt(record, indexes, 'sku') || null;
    const barcode = valueAt(record, indexes, 'barcode') || null;
    if (sku && usedSkus.has(sku.toLowerCase())) errors.push(`SKU “${sku}” already exists in the catalogue or this file.`);
    if (barcode && usedBarcodes.has(barcode.toLowerCase())) errors.push(`Barcode “${barcode}” already exists in the catalogue or this file.`);
    if (sku) usedSkus.add(sku.toLowerCase());
    if (barcode) usedBarcodes.add(barcode.toLowerCase());

    // Stock must only change through the inventory ledger and receiving/adjustment workflows.
    if (indexes.has('stock') || indexes.has('quantity') || indexes.has('on_hand')) {
      errors.push('Stock columns are not imported. Use Inventory so every stock change has a movement record.');
    }

    const image = valueAt(record, indexes, 'image_url', 'image', 'primary_image');
    if (image) {
      try {
        if (new URL(image).protocol !== 'https:') throw new Error('not https');
      } catch {
        errors.push('Image URL must be a valid HTTPS URL.');
      }
    }

    const statusValue = valueAt(record, indexes, 'status', 'catalogue_status').toLowerCase();
    const catalogueStatus: CatalogueStatus = statusValue === 'published' ? 'published' : statusValue === 'archived' ? 'archived' : 'draft';
    const searchKeywords = valueAt(record, indexes, 'search_keywords', 'keywords')
      .split(/[;|]/).map((keyword) => keyword.trim()).filter(Boolean).slice(0, 30);
    const rowValues: ProductCsvDraft = {
      name,
      brand: valueAt(record, indexes, 'brand') || null,
      category_id: categoryId || null,
      sku,
      barcode,
      unit: valueAt(record, indexes, 'unit') || null,
      price,
      mrp,
      cost_price: costPrice,
      description: valueAt(record, indexes, 'description') || null,
      image: image || null,
      is_bestseller: parseBoolean(valueAt(record, indexes, 'bestseller', 'is_bestseller')),
      catalogue_status: catalogueStatus,
      seo_title: valueAt(record, indexes, 'seo_title') || null,
      seo_description: valueAt(record, indexes, 'seo_description') || null,
      search_keywords: searchKeywords,
    };
    rows.push({ line: index + 2, values: errors.length ? null : rowValues, errors });
  });

  return { rows, headers, fatalError: null };
}

export function productCsvTemplate() {
  const headers = [
    'Name', 'Brand', 'Category', 'SKU', 'Barcode', 'Unit', 'Selling Price', 'MRP',
    'Cost Price', 'Description', 'Image URL', 'Bestseller', 'Status', 'SEO Title',
    'SEO Description', 'Search Keywords',
  ];
  const example = [
    'Fresh Apples', 'Daily Shop Select', 'Fruits', 'DS-APL-001', '890000000001',
    '1 kg', '180', '200', '125', 'Crisp seasonal apples', 'https://example.com/apple.jpg',
    'No', 'draft', 'Fresh Apples | The Daily Shop', 'Buy fresh apples from The Daily Shop.', 'apple; fresh fruit; seasonal',
  ];
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
  return `\uFEFF${[headers, example].map((row) => row.map(quote).join(',')).join('\r\n')}`;
}
