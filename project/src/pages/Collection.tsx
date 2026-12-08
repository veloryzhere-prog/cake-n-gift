import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import ProductCard from '@/components/ProductCard';
import { useCatalog, getCollectionProductIds, getPublishedCollection } from '@/lib/commerce';
import type { Product, ProductCollection } from '@/lib/types';

function matchesRule(product: Product, rule: ProductCollection['rule_definition']) {
  if (rule.category_id && product.category_id !== rule.category_id) return false;
  if (rule.brand && !(product.brand || '').toLowerCase().includes(rule.brand.toLowerCase())) return false;
  if (rule.min_price !== undefined && product.price < rule.min_price) return false;
  if (rule.max_price !== undefined && product.price > rule.max_price) return false;
  if (rule.in_stock && product.stock <= 0) return false;
  if (rule.bestseller && !product.is_bestseller) return false;
  if (rule.keywords?.length) {
    const haystack = `${product.name} ${product.brand || ''} ${product.description || ''} ${(product.search_keywords || []).join(' ')}`.toLowerCase();
    if (!rule.keywords.some((keyword) => haystack.includes(keyword.toLowerCase()))) return false;
  }
  return true;
}

export default function CollectionPage() {
  const { slug = '' } = useParams();
  const { products, loading: catalogLoading, error: catalogError } = useCatalog();
  const [collection, setCollection] = useState<ProductCollection | null>(null);
  const [manualIds, setManualIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setCollection(null);
    setManualIds([]);
    (async () => {
      try {
        const result = await getPublishedCollection(slug);
        if (!result) throw new Error('This collection is not available.');
        const ids = result.collection_type === 'manual' ? await getCollectionProductIds(result.id) : [];
        if (active) { setCollection(result); setManualIds(ids); }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'The collection could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!collection) return;
    const title = collection.title;
    const previous = document.title;
    document.title = `${title} | Cake n Gifts`;
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const created = !description;
    if (!description) { description = document.createElement('meta'); description.name = 'description'; document.head.appendChild(description); }
    const previousDescription = description.content;
    description.content = collection.description || `Explore ${title} at Cake n Gifts.`;
    return () => { document.title = previous; if (description) { if (created) description.remove(); else description.content = previousDescription; } };
  }, [collection]);

  const collectionProducts = useMemo(() => {
    if (!collection) return [];
    if (collection.collection_type === 'manual') {
      const order = new Map(manualIds.map((id, index) => [id, index]));
      return products.filter((product) => order.has(product.id)).sort((a, b) => (order.get(a.id) || 0) - (order.get(b.id) || 0));
    }
    return products.filter((product) => matchesRule(product, collection.rule_definition));
  }, [collection, manualIds, products]);

  if (loading || catalogLoading) return <div className="mx-auto max-w-7xl px-4 py-12"><div className="h-64 animate-pulse rounded-3xl bg-slate-100" /><div className="mt-6 h-8 w-64 animate-pulse rounded bg-slate-100" /></div>;
  if (error || catalogError || !collection) return <div className="mx-auto max-w-3xl px-4 py-20 text-center"><p className="font-semibold text-slate-900">Collection unavailable</p><p role="alert" className="mt-2 text-sm text-slate-500">{error || catalogError || 'This collection could not be found.'}</p><Link to="/products" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white"><ArrowLeft className="h-4 w-4" /> Browse products</Link></div>;

  return (
    <div className="mx-auto max-w-7xl px-4 py-7 sm:py-10">
      <nav className="mb-4 text-xs text-slate-500"><Link to="/" className="hover:text-emerald-700">Home</Link><span className="mx-2">/</span><Link to="/products" className="hover:text-emerald-700">Products</Link><span className="mx-2">/</span><span className="text-slate-800">{collection.title}</span></nav>
      <header className="relative isolate overflow-hidden rounded-3xl bg-slate-950 text-white">
        {collection.image_url && <img src={collection.image_url} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-35" />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-slate-950/95 via-slate-950/75 to-slate-950/25" />
        <div className="max-w-3xl px-6 py-10 sm:px-10 sm:py-14"><span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em]"><Sparkles className="h-3 w-3" /> Curated for your store</span><h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">{collection.title}</h1>{collection.description && <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/75 sm:text-base">{collection.description}</p>}<p className="mt-5 text-xs font-semibold text-white/65">{collectionProducts.length} products</p></div>
      </header>
      {collectionProducts.length ? <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{collectionProducts.map((product) => <ProductCard key={product.id} product={product} />)}</section> : <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center"><p className="font-semibold text-slate-800">No products in this collection yet</p><p className="mt-1 text-sm text-slate-500">Check back soon or browse the full catalogue.</p><Link to="/products" className="mt-4 inline-block font-semibold text-emerald-700 hover:underline">Browse all products</Link></div>}
    </div>
  );
}
