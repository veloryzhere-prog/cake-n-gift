import type { Category, Product } from './types';

export function searchProducts(
  products: Product[],
  categories: Category[],
  query: string,
): Product[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return [];

  const terms = normalizedQuery.split(/\s+/).filter(Boolean);
  const categoryNames = new Map(categories.map((category) => [category.id, category.name.toLocaleLowerCase()]));

  return products
    .map((product, index) => {
      const name = product.name.toLocaleLowerCase();
      const brand = (product.brand || '').toLocaleLowerCase();
      const description = (product.description || '').toLocaleLowerCase();
      const unit = (product.unit || '').toLocaleLowerCase();
      const category = categoryNames.get(product.category_id || '') || '';
      const fields = [name, brand, description, unit, category];
      if (!terms.every((term) => fields.some((field) => field.includes(term)))) return null;

      const score = terms.reduce((total, term) => {
        if (name.startsWith(term)) return total + 8;
        if (name.includes(term)) return total + 6;
        if (brand.includes(term)) return total + 4;
        if (category.includes(term)) return total + 3;
        if (unit.includes(term)) return total + 2;
        return total + 1;
      }, 0) + (name.includes(normalizedQuery) ? 10 : 0);

      return { product, index, score };
    })
    .filter((result): result is { product: Product; index: number; score: number } => result !== null)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ product }) => product);
}
