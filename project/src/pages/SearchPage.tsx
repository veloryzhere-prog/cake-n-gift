import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Clock, Search as SearchIcon, ShoppingBag } from 'lucide-react';
import { useCatalog } from '@/lib/commerce';
import ProductCard from '@/components/ProductCard';
import { useStore } from '@/store/StoreContext';
import { formatPrice } from '@/lib/utils';
import { searchProducts } from '@/lib/productSearch';

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const [input, setInput] = useState(query);
  const { products, categories, loading, error } = useCatalog();
  const { recentSearches, addRecentSearch } = useStore();

  useEffect(() => {
    setInput(query);
    if (query.trim()) addRecentSearch(query.trim());
  }, [query, addRecentSearch]);

  const results = useMemo(
    () => searchProducts(products, categories, query),
    [products, categories, query],
  );
  const suggestions = useMemo(() => {
    const text = input.trim();
    if (!text || text.toLocaleLowerCase() === query.trim().toLocaleLowerCase()) return [];
    return searchProducts(products, categories, text).slice(0, 5);
  }, [categories, input, products, query]);
  const matchedCategories = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return [];
    return categories.filter((category) => category.name.toLocaleLowerCase().includes(normalized));
  }, [categories, query]);

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const normalized = input.trim();
    if (normalized) setSearchParams({ q: normalized });
    else setSearchParams({});
  };

  return (
    <div className="ds-page mx-auto max-w-7xl px-4 py-6">
      <form onSubmit={handleSearch} className="relative mb-6">
        <div className="relative">
          <SearchIcon className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
          <input
            autoFocus
            type="search"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Search products, brands, or categories"
            aria-label="Search products, brands, or categories"
            aria-controls="product-search-suggestions"
            className="ds-input w-full py-3.5 pl-12 pr-4 text-base shadow-sm"
          />
        </div>
        {suggestions.length > 0 && (
          <div id="product-search-suggestions" className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-xl">
            {suggestions.map((product) => (
              <Link
                key={product.id}
                to={`/products/${product.id}`}
                className="flex items-center gap-3 border-b border-gray-100 px-4 py-3 last:border-0 hover:bg-green-50"
              >
                {product.image ? (
                  <img src={product.image} alt="" className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-lg bg-green-50 text-green-700"><ShoppingBag className="h-5 w-5" /></span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-gray-900">{product.name}</span>
                  <span className="block truncate text-xs text-gray-500">{product.brand || product.unit || 'Available in the store catalog'}</span>
                </span>
                <span className="shrink-0 text-sm font-bold text-gray-900">{formatPrice(product.price)}</span>
              </Link>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          Could not load the store catalog: {error}
        </div>
      )}

      {!query && (
        <div className="space-y-7">
          {recentSearches.length > 0 && (
            <section aria-labelledby="recent-searches-heading">
              <h2 id="recent-searches-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-700">
                <Clock className="h-4 w-4" /> Recent searches
              </h2>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setSearchParams({ q: term })}
                    className="rounded-full bg-gray-100 px-4 py-2 text-sm text-gray-700 transition hover:bg-green-50 hover:text-green-700"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </section>
          )}
          <section aria-labelledby="browse-categories-heading">
            <h2 id="browse-categories-heading" className="mb-3 text-sm font-semibold text-gray-700">Browse store categories</h2>
            {loading ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-20 animate-pulse rounded-2xl bg-gray-100" />)}
              </div>
            ) : categories.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {categories.map((category) => (
                  <Link
                    key={category.id}
                    to={`/category/${category.slug}`}
                    className="group flex items-center gap-3 rounded-2xl surface surface-hover p-4"
                  >
                    {category.image ? (
                      <img src={category.image} alt="" className="h-12 w-12 rounded-xl object-cover" />
                    ) : (
                      <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-xl bg-green-50 text-green-700"><ShoppingBag className="h-5 w-5" /></span>
                    )}
                    <span className="text-sm font-semibold text-gray-700 group-hover:text-green-700">{category.name}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="rounded-2xl bg-white p-5 text-sm text-gray-600 ring-1 ring-gray-100">No product categories are published yet.</p>
            )}
          </section>
        </div>
      )}

      {query && (
        <>
          <div className="mb-4">
            <h1 className="ds-page-heading text-2xl">Search results for “{query}”</h1>
            {!loading && <p className="text-sm text-gray-500">{results.length} products found</p>}
          </div>

          {matchedCategories.length > 0 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {matchedCategories.map((category) => (
                <Link
                  key={category.id}
                  to={`/category/${category.slug}`}
                  className="rounded-full bg-green-50 px-4 py-1.5 text-sm font-medium text-green-700 hover:bg-green-100"
                >
                  Browse {category.name} →
                </Link>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-64 animate-pulse rounded-2xl bg-gray-100" />)}
            </div>
          ) : results.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
              <SearchIcon className="h-12 w-12 text-gray-300" />
              <h2 className="mt-4 font-semibold text-gray-800">No products match “{query}”</h2>
              <p className="mt-1 text-sm text-gray-500">Try another product name, brand, or category.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {results.map((product) => <ProductCard key={product.id} product={product} />)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
