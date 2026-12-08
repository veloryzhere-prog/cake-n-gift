import { useState, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { SlidersHorizontal, X, ChevronDown, Search } from 'lucide-react';
import { useCatalog } from '@/lib/commerce';
import ProductCard from '@/components/ProductCard';
import { motion, AnimatePresence } from 'framer-motion';

export default function Products({ categorySlug }: { categorySlug?: string } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { products, categories, loading, error } = useCatalog();
  const [showFilters, setShowFilters] = useState(false);

  const selectedCategory = searchParams.get('category') ?? categorySlug ?? '';
  const availableOnly = searchParams.get('available') === '1';
  const bestOnly = searchParams.get('best') === '1';
  const sortBy = searchParams.get('sort') || 'popular';
  const searchQuery = searchParams.get('q') || '';
  const maxPrice = searchParams.get('price') || '';
  const minDiscount = searchParams.get('discount') || '';

  const filtered = useMemo(() => {
    let result = [...products];

    if (selectedCategory) {
      const cat = categories.find((c) => c.slug === selectedCategory);
      result = cat ? result.filter((p) => p.category_id === cat.id) : [];
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (p) =>
          [p.name, p.brand, p.description, p.unit, ...(p.search_keywords || [])].some((value) => (value || '').toLowerCase().includes(q))
      );
    }

    if (availableOnly) result = result.filter(p => p.stock > 0);
    if (bestOnly) result = result.filter(p => p.is_bestseller);
    if (maxPrice) result = result.filter((p) => p.price <= parseFloat(maxPrice));
    if (minDiscount)
      result = result.filter(
        (p) => (p.mrp > 0 ? ((p.mrp - p.price) / p.mrp) * 100 : 0) >= parseFloat(minDiscount)
      );

    switch (sortBy) {
      case 'price-low':
        result.sort((a, b) => a.price - b.price);
        break;
      case 'price-high':
        result.sort((a, b) => b.price - a.price);
        break;
      case 'discount':
        result.sort((a, b) => (b.mrp > 0 ? (b.mrp - b.price) / b.mrp : 0) - (a.mrp > 0 ? (a.mrp - a.price) / a.mrp : 0));
        break;
      case 'bestseller':
        result.sort((a, b) => Number(b.is_bestseller) - Number(a.is_bestseller));
        break;
      case 'newest':
        result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
      default:
        result.sort((a, b) => b.rating - a.rating);
    }

    return result;
  }, [products, categories, selectedCategory, sortBy, searchQuery, maxPrice, minDiscount, availableOnly, bestOnly]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (key === 'category' && !value && categorySlug) next.set(key, '');
    else if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const FilterContent = () => (
    <div className="space-y-6">
      <div>
        <h3 className="mb-3 font-semibold text-gray-900 text-sm">Categories</h3>
        <div className="space-y-1.5">
          <button
            onClick={() => updateParam('category', '')}
            className={`block w-full rounded-lg px-3 py-1.5 text-left text-sm transition ${
              !selectedCategory
                ? 'bg-green-50 font-semibold text-green-700'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            Full menu
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              onClick={() => updateParam('category', c.slug)}
              className={`block w-full rounded-lg px-3 py-1.5 text-left text-sm transition ${
                selectedCategory === c.slug
                  ? 'bg-green-50 font-semibold text-green-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-semibold text-gray-900 text-sm">Max Price</h3>
        <input
          type="range"
          min="0"
          max={Math.max(1000,Math.ceil(Math.max(0,...products.map(p=>p.price))/50)*50)}
          step="50"
          value={maxPrice || String(Math.max(1000,Math.ceil(Math.max(0,...products.map(p=>p.price))/50)*50))}
          onChange={(e) => updateParam('price', e.target.value)}
          className="w-full accent-brand-green"
        />
        <div className="mt-1 text-sm text-gray-600">
          {maxPrice ? 'Up to ₹'+maxPrice : 'Any price'}
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-semibold text-gray-900 text-sm">Min Discount</h3>
        <div className="flex flex-wrap gap-2">
          {['', '5', '10', '15', '20'].map((d) => (
            <button
              key={d}
              onClick={() => updateParam('discount', d)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                (minDiscount || '') === d
                  ? 'bg-brand-green text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {d ? `${d}%+` : 'Any'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="ds-page mx-auto max-w-7xl px-4 py-7">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="ds-eyebrow mb-2">Cake n Gifts · Food menu</p>
          <h1 className="ds-page-heading">
          {selectedCategory
            ? categories.find((c) => c.slug === selectedCategory)?.name || 'Products'
            : 'Full menu'}
          </h1>
          <p className="mt-2 text-sm text-gray-500">{filtered.length} items found</p>
        </div>
        <Link to="/offers" className="text-sm font-bold text-brand-green hover:text-green-800">Explore current offers</Link>
      </div>

      <div className="cng-menu-search"><Search size={19}/><input aria-label="Search the food menu" placeholder="Search cakes, pizza, burgers…" value={searchQuery} onChange={e=>updateParam('q',e.target.value)}/>{searchQuery && <button type="button" aria-label="Clear search" onClick={()=>updateParam('q','')}><X size={18}/></button>}</div>
      <div className="flex flex-wrap gap-2 mb-4 cng-quick-filters"><button aria-pressed={availableOnly} onClick={()=>updateParam('available',availableOnly?'':'1')}>Available now</button><button aria-pressed={bestOnly} onClick={()=>updateParam('best',bestOnly?'':'1')}>Bestsellers</button><Link to="/custom-cake">Custom cake ↗</Link></div>
      <div className="cng-menu-pills no-scrollbar mb-5 flex gap-2 overflow-x-auto pb-2"><button onClick={() => updateParam('category', '')} aria-pressed={!selectedCategory}>All items</button>{categories.map(c => <button key={c.id} onClick={() => updateParam('category', c.slug)} aria-pressed={selectedCategory === c.slug}>{c.name}</button>)}</div>
      <div className="flex gap-6">
        {/* Desktop sidebar */}
        <aside className="hidden md:block w-56 shrink-0">
          <div className="sticky top-24 surface p-5">
            <FilterContent />
          </div>
        </aside>

        {/* Main */}
        <div className="min-w-0 flex-1">
          {/* Sort bar */}
          <div className="mb-4 flex items-center justify-between rounded-2xl surface px-4 py-3">
            <button
              onClick={() => setShowFilters(true)}
              className="flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-brand-charcoal md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4 text-brand-charcoal" /> Filters
            </button>
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => updateParam('sort', e.target.value)}
                className="ds-input appearance-none py-2 pl-3 pr-8 text-sm font-semibold text-brand-charcoal"
              >
                <option value="popular">Sort: Popular</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="discount">Discount</option>
                <option value="newest">Newest</option>
                <option value="bestseller">Best Sellers</option>
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-64 skeleton rounded-2xl" />
              ))}
            </div>
          ) : error ? (
            <div role="alert" className="rounded-2xl surface p-6 text-sm text-red-700">
              Could not load the store catalog: {error}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl surface py-16 text-center">
              <Search className="h-12 w-12 text-gray-300" />
              {products.length === 0 ? (
                <>
                  <h3 className="mt-4 font-semibold text-brand-charcoal">The store catalog is being prepared</h3>
                  <p className="mt-1 text-sm text-gray-500">There are no products listed right now. Please check back soon.</p>
                </>
              ) : (
                <>
                  <h3 className="mt-4 font-semibold text-brand-charcoal">
                    {searchQuery ? 'No products match your search' : 'No items found'}
                  </h3>
                  <p className="mt-1 text-sm text-gray-500">Try changing your search or filters.</p>
                  <Link
                    to="/products"
                    className="mt-4 btn-cta px-5 py-2 text-sm font-semibold"
                  >
                    Clear Filters
                  </Link>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile filter sheet */}
      <AnimatePresence>
        {showFilters && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowFilters(false)}
              className="fixed inset-0 z-[70] bg-black/40 md:hidden"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              role="dialog"
              aria-modal="true"
              aria-label="Product filters"
              className="fixed bottom-0 left-0 right-0 z-[80] max-h-[80vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl md:hidden"
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-bold text-gray-900">Filters</h3>
                <button onClick={() => setShowFilters(false)} aria-label="Close filters" className="rounded-lg p-1 hover:bg-gray-100">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <FilterContent />
              <button
                onClick={() => setShowFilters(false)}
                className="mt-6 w-full rounded-xl bg-brand-green py-3 text-sm font-semibold text-white"
              >
                Apply Filters
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
