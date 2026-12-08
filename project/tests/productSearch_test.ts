import { assertEquals } from "jsr:@std/assert";
import { searchProducts } from "../src/lib/productSearch.ts";
import type { Category, Product } from "../src/lib/types.ts";

const products: Product[] = [
  {
    id: '1', name: 'Whole Milk', brand: 'Daily Farm', category_id: 'dairy',
    description: 'Pasteurized', image: null, unit: '1 L', mrp: 40, price: 35,
    stock: 5, low_stock_threshold: 2, sku: null, is_active: true,
    is_bestseller: false, rating: 0, created_at: '',
  },
  {
    id: '2', name: 'Milk Chocolate', brand: 'Sweet Co', category_id: 'snacks',
    description: 'A chocolate bar', image: null, unit: '100 g', mrp: 50, price: 45,
    stock: 2, low_stock_threshold: 2, sku: null, is_active: true,
    is_bestseller: false, rating: 0, created_at: '',
  },
  {
    id: '3', name: 'Brown Bread', brand: 'Daily Farm', category_id: 'bakery',
    description: 'Whole wheat loaf', image: null, unit: '400 g', mrp: 40, price: 38,
    stock: 8, low_stock_threshold: 2, sku: null, is_active: true,
    is_bestseller: false, rating: 0, created_at: '',
  },
];
const categories: Category[] = [
  { id: 'dairy', name: 'Dairy', slug: 'dairy', icon: null, image: null, sort_order: 0, is_active: true },
  { id: 'snacks', name: 'Snacks', slug: 'snacks', icon: null, image: null, sort_order: 0, is_active: true },
  { id: 'bakery', name: 'Bakery', slug: 'bakery', icon: null, image: null, sort_order: 0, is_active: true },
];

Deno.test("product search ranks name matches and supports multiple terms", () => {
  assertEquals(searchProducts(products, categories, 'milk').map((product) => product.id), ['2', '1']);
  assertEquals(searchProducts(products, categories, 'dairy 1 l').map((product) => product.id), ['1']);
});

Deno.test("product search returns no results for unmatched queries", () => {
  assertEquals(searchProducts(products, categories, 'fresh apples').length, 0);
});
