import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Heart, Plus, Minus, ShoppingCart, Star, Truck, ChevronRight, Banknote, PackageCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Review } from '@/lib/types';
import { useStore } from '@/store/StoreContext';
import { formatPrice, discountPercent } from '@/lib/utils';
import ProductCard from '@/components/ProductCard';
import { useCatalog } from '@/lib/commerce';
import { useDevSettings } from '@/lib/useStoreConfig';
import { MAX_CART_QUANTITY } from '@/lib/cartRules';
import { foodImage } from '@/lib/foodBrand';

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart, toggleWishlist, isWishlisted, setCartOpen } = useStore();
  const { products, categories, loading, error } = useCatalog();
  const { settings: devSettings } = useDevSettings();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [qty, setQty] = useState(1);
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const product = products.find((item) => item.id === id) ?? null;
  const gallery = (product?.images?.length ? product.images : product?.image ? [product.image] : product && foodImage(product.name) ? [foodImage(product.name)!] : [])
    .filter((image) => Boolean(image));
  const selectedImage = activeImage && gallery.includes(activeImage) ? activeImage : gallery[0] ?? null;
  const categoryName = categories.find((category) => category.id === product?.category_id)?.name ?? product?.category_id ?? 'Uncategorized';
  const options = product?.option_group ? products.filter(item => item.option_group === product.option_group && item.category_id === product.category_id).sort((a,b)=>a.price-b.price || a.name.localeCompare(b.name)) : [];
  const related = products
    .filter((item) => item.category_id === product?.category_id && item.id !== id)
    .slice(0, 5);

  useEffect(() => {
    setActiveImage(null);
    setQty(1);
  }, [id]);

  useEffect(() => {
    if (!product) return;
    const previousTitle = document.title;
    document.title = `${product.seo_title || product.name} | Cake n Gifts`;
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const created = !description;
    if (!description) { description = document.createElement('meta'); description.name = 'description'; document.head.appendChild(description); }
    const previousDescription = description.content;
    description.content = product.seo_description || product.description || `Shop ${product.name} at Cake n Gifts.`;
    return () => { document.title = previousTitle; if (description) { if (created) description.remove(); else description.content = previousDescription; } };
  }, [product]);

  useEffect(() => {
    (async () => {
      if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        setReviews([]);
        return;
      }
      const { data: revs } = await supabase.from('reviews').select('*').eq('product_id', id).eq('is_demo', false);
      setReviews(revs || []);
    })();
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className="grid gap-8 md:grid-cols-2">
          <div className="aspect-square skeleton rounded-2xl" />
          <div className="space-y-4">
            <div className="h-8 w-3/4 skeleton rounded" />
            <div className="h-6 w-1/2 skeleton rounded" />
            <div className="h-24 skeleton rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <h2 className="text-xl font-bold text-gray-800">
          {error ? 'Store catalog unavailable' : 'Product not found'}
        </h2>
        {error && <p role="alert" className="mt-2 max-w-md text-sm text-red-600">{error}</p>}
        <Link to="/products" className="mt-4 rounded-xl bg-brand-green px-5 py-2 text-sm font-semibold text-white">
          Browse Products
        </Link>
      </div>
    );
  }

  const discount = discountPercent(product.mrp, product.price);
  const outOfStock = product.stock <= 0;
  const codEnabled = devSettings.cod_enabled !== 'false';

  return (
    <div className="ds-page mx-auto max-w-7xl px-4 py-6">
      {/* Breadcrumb */}
      <nav className="mb-4 flex items-center gap-1 text-sm text-gray-500">
        <Link to="/" className="hover:text-green-600">Home</Link>
        <ChevronRight className="h-3 w-3" />
        <Link to="/products" className="hover:text-green-600">Products</Link>
        <ChevronRight className="h-3 w-3" />
        <span className="text-gray-700 line-clamp-1">{product.name}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-2">
        {/* Image */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative overflow-hidden surface"
        >
          <div className="aspect-square">
            {selectedImage ? (
              <img src={selectedImage} alt={product.image || product.images?.length ? product.name : 'Illustrative food photo'} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center bg-green-50 text-green-700/40">
                <ShoppingCart aria-hidden="true" className="h-16 w-16" strokeWidth={1.4} />
              </div>
            )}
          </div>
          {discount > 0 && (
            <span className="absolute top-4 left-4 rounded-xl bg-brand-green px-3 py-1 text-sm font-bold text-white">
              {discount}% OFF
            </span>
          )}
        </motion.div>

        {gallery.length > 1 && (
          <div className="flex gap-2 overflow-x-auto md:col-start-1 md:row-start-2" aria-label="Product images">
            {gallery.map((image, index) => (
              <button
                key={`${image}-${index}`}
                type="button"
                aria-label={`Show product image ${index + 1}`}
                aria-pressed={selectedImage === image}
                onClick={() => setActiveImage(image)}
                className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 ${selectedImage === image ? 'border-green-600' : 'border-transparent'}`}
              >
                <img src={image} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* Info */}
        <div className="surface p-5 sm:p-6">
          <div className="flex items-center gap-2">
            {product.rating > 0
              ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800"><Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {product.rating}</span>
              : <span className="text-xs text-gray-500">No verified ratings yet</span>}
            {product.brand && (
              <span className="text-sm text-gray-500">by {product.brand}</span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold text-gray-900">{product.name}</h1>
          {options.length > 1 && <section className="cng-option-picker" aria-label="Choose size or flavour"><h2>Choose your option</h2><p>Each option has its own price and availability.</p><div className="cng-option-grid">{options.map(option=><Link key={option.id} to={`/products/${option.id}`} aria-current={option.id===product.id?'true':undefined} className="cng-option" ><span>{option.option_label || option.unit || option.name}</span><strong>{formatPrice(option.price)}</strong>{option.stock<=0 && <small>Sold out</small>}</Link>)}</div></section>}
          {/cake|pizza/i.test(categoryName) && <Link className="mt-3 inline-flex text-sm font-semibold text-orange-800 underline underline-offset-4" to={/cake/i.test(categoryName)?'/custom-cake':'/help'}>{/cake/i.test(categoryName)?'Request a personalised cake':'Ask about toppings or special requests'} →</Link>}
          <p className="mt-1 text-sm text-gray-500">{product.unit}</p>

          <div className="mt-4 flex items-end gap-3">
            <span className="text-3xl font-bold text-brand-charcoal">{formatPrice(product.price)}</span>
            {discount > 0 && (
              <span className="text-lg text-gray-400 line-through">{formatPrice(product.mrp)}</span>
            )}
            {discount > 0 && (
              <span className="rounded-lg bg-brand-green-50 px-2 py-0.5 text-sm font-bold text-brand-green">
                Save {formatPrice(product.mrp - product.price)}
              </span>
            )}
          </div>

          <div className="mt-3">
            {outOfStock ? (
              <span className="inline-block rounded-lg bg-red-50 px-3 py-1 text-sm font-semibold text-red-600">
                Currently Out of Stock
              </span>
            ) : product.stock <= product.low_stock_threshold ? (
              <span className="inline-block rounded-lg bg-orange-50 px-3 py-1 text-sm font-semibold text-orange-600">
                Only {product.stock} left in stock!
              </span>
            ) : (
              <span className="inline-block rounded-lg bg-green-50 px-3 py-1 text-sm font-semibold text-green-700">
                In Stock
              </span>
            )}
          </div>

          {product.description && (
            <div className="mt-4">
              <h3 className="font-semibold text-gray-900 text-sm">Description</h3>
              <p className="mt-1 text-sm text-gray-600">{product.description}</p>
            </div>
          )}
          {!product.description && (
            <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              The store has not added a longer description for this product yet. Check the item name, unit, listed price, and availability above before adding it to your basket.
            </p>
          )}

          <div className="mt-4 rounded-xl bg-gray-50 p-4">
            <h3 className="font-semibold text-gray-900 text-sm">Key Information</h3>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div className="text-gray-500">Brand</div>
              <div className="font-medium text-gray-800">{product.brand || 'N/A'}</div>
              <div className="text-gray-500">Unit</div>
              <div className="font-medium text-gray-800">{product.unit || 'N/A'}</div>
              <div className="text-gray-500">SKU</div>
              <div className="font-medium text-gray-800">{product.sku || 'N/A'}</div>
              <div className="text-gray-500">Category</div>
              <div className="font-medium text-gray-800">{categoryName}</div>
            </div>
          </div>

          {/* Actions */}
          {!outOfStock && (
            <div className="mt-5 flex items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border-2 border-gray-200 px-2">
                <button aria-label="Decrease quantity" onClick={() => setQty(Math.max(1, qty - 1))} className="rounded-lg p-2 text-gray-600 hover:bg-green-50 hover:text-green-700">
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-[30px] text-center font-bold">{qty}</span>
                <button aria-label="Increase quantity" disabled={qty >= Math.min(product.stock, MAX_CART_QUANTITY)} onClick={() => setQty(Math.min(product.stock, MAX_CART_QUANTITY, qty + 1))} className="rounded-lg p-2 text-gray-600 hover:bg-green-50 hover:text-green-700 disabled:cursor-not-allowed disabled:opacity-40">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <button
                onClick={() => { addToCart(product, qty); }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl btn-cta py-3 text-sm font-semibold shadow-sm"
              >
                <ShoppingCart className="h-5 w-5" /> Add to Cart
              </button>
              <button
                onClick={() => { addToCart(product, qty); setCartOpen(false); navigate('/checkout'); }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl btn-outline-cta py-3 text-sm font-semibold"
              >
                Buy Now
              </button>
              <button
                onClick={() => toggleWishlist(product.id)}
                className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-gray-200 hover:border-red-300"
              >
                <Heart className={`h-5 w-5 ${isWishlisted(product.id) ? 'fill-red-500 text-red-500' : 'text-gray-400'}`} />
              </button>
            </div>
          )}

          {/* Trust badges */}
          <div className="mt-5 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-white p-3 ring-1 ring-gray-100">
              <Truck className="mx-auto h-5 w-5 text-green-600" />
              <p className="mt-1 text-xs text-gray-600">Local delivery</p>
            </div>
            <div className="rounded-xl bg-white p-3 ring-1 ring-gray-100">
              <Banknote className="mx-auto h-5 w-5 text-green-600" />
              <p className="mt-1 text-xs text-gray-600">{codEnabled ? 'Cash on Delivery' : 'Payment at checkout'}</p>
            </div>
            <div className="rounded-xl bg-white p-3 ring-1 ring-gray-100">
              <PackageCheck className="mx-auto h-5 w-5 text-green-600" />
              <p className="mt-1 text-xs text-gray-600">Stock rechecked at checkout</p>
            </div>
          </div>
        </div>
      </div>

      {/* Reviews */}
      {reviews.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-bold text-gray-900 mb-4">Customer Reviews</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {reviews.map((r) => (
              <div key={r.id} className="rounded-2xl bg-white p-4 ring-1 ring-gray-100 shadow-sm">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-green-100 text-sm font-bold text-green-700">
                    {r.customer_name.charAt(0)}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-gray-900">{r.customer_name}</div>
                    <div className="flex">
                      {Array.from({ length: 5 }).map((_, j) => (
                        <Star key={j} className={`h-3 w-3 ${j < r.rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-200'}`} />
                      ))}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-sm text-gray-600">{r.comment}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Related */}
      {related.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-bold text-gray-900 mb-4">You May Also Like</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
