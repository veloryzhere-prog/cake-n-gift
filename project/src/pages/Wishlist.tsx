import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingCart, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import type { Product } from '@/lib/types';
import { formatPrice, discountPercent } from '@/lib/utils';

export default function Wishlist() {
  const { wishlist, toggleWishlist, addToCart, userId } = useStore();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      if (wishlist.length === 0) {
        setProducts([]);
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from('products')
        .select('*')
        .in('id', wishlist);
      setProducts(data || []);
      setLoading(false);
    })();
  }, [wishlist]);

  if (loading) {
    return <div className="ds-page mx-auto max-w-4xl px-4 py-6"><div className="h-64 skeleton rounded-2xl" /></div>;
  }

  return (
    <div className="ds-page mx-auto max-w-4xl px-4 py-7">
      <p className="ds-eyebrow mb-2">Saved for later</p>
      <h1 className="ds-page-heading mb-6">My Wishlist</h1>

      {products.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
          <Heart className="h-12 w-12 text-gray-300" />
          <h3 className="mt-4 font-semibold text-gray-800">Your wishlist is empty</h3>
          <p className="mt-1 text-sm text-gray-500">Save items you love for later</p>
          <Link to="/products" className="mt-4 rounded-xl bg-brand-green px-5 py-2 text-sm font-semibold text-white hover:bg-orange-800">
            Browse Products
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => {
            const discount = discountPercent(p.mrp, p.price);
            return (
              <div key={p.id} className="rounded-2xl surface p-4">
                <div className="flex gap-3">
                  <Link to={`/products/${p.id}`}>
                    <img src={p.image || ''} alt="" className="h-20 w-20 rounded-xl object-cover" />
                  </Link>
                  <div className="flex-1">
                    <Link to={`/products/${p.id}`}>
                      <h3 className="font-semibold text-gray-900 text-sm line-clamp-2">{p.name}</h3>
                    </Link>
                    <p className="text-xs text-gray-500">{p.unit}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="font-bold text-gray-900">{formatPrice(p.price)}</span>
                      {discount > 0 && <span className="text-xs text-gray-400 line-through">{formatPrice(p.mrp)}</span>}
                    </div>
                  </div>
                  <button onClick={() => toggleWishlist(p.id)} className="text-gray-400 hover:text-red-500">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <button
                  onClick={() => addToCart(p)}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-brand-green py-2 text-sm font-semibold text-white hover:bg-orange-800"
                >
                  <ShoppingCart className="h-4 w-4" /> Add to Cart
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
