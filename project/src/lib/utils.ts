export function formatPrice(n: number): string {
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

export function discountPercent(mrp: number, price: number): number {
  if (mrp <= 0 || price >= mrp) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isStoreOpen(): boolean {
  const h = new Date().getHours();
  return h >= 7 && h < 22;
}

export function generateOrderNumber(): string {
  const n = Math.floor(10000 + Math.random() * 90000);
  return 'TDS' + n;
}
