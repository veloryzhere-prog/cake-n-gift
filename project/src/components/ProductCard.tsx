import { Link } from 'react-router-dom';
import { Heart, Plus, Minus, Check, ShoppingBag, Star } from 'lucide-react';
import { motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '@/store/StoreContext';
import { formatPrice, discountPercent } from '@/lib/utils';
import type { Product } from '@/lib/types';
import { fadeUp } from '@/lib/motion';
import { MAX_CART_QUANTITY } from '@/lib/cartRules';
import { foodImage } from '@/lib/foodBrand';

export default function ProductCard({ product }: { product: Product }) {
  const { cart, addToCart, updateQty, toggleWishlist, isWishlisted } = useStore();
  const inCart = cart.find((i) => i.product.id === product.id);
  const [imgError, setImgError] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const discount = discountPercent(product.mrp, product.price);
  const outOfStock = product.stock <= 0;

  const handleAdd = (p: Product) => {
    // Call business logic immediately
    addToCart(p);
    // Presentation-only transient confirmation
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 900);
  };

  return (
    <motion.div
      variants={fadeUp}
      initial="off"
      whileInView="on"
      viewport={{ once: true }}
      whileHover={{ y: -2 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      className="cng-food-card group relative flex flex-col overflow-hidden rounded-2xl surface surface-hover"
    >
      <Link to={`/products/${product.id}`} className="relative block">
        <div className="relative aspect-[4/3] overflow-hidden bg-[#fff4ec]">
          {!imgError && (product.image || foodImage(product.name)) ? (
            <img
              src={product.image || foodImage(product.name)}
              alt={product.image ? product.name : 'Illustrative food photo'}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#fff1e8] to-[#ffe7d7]">
              <ShoppingBag aria-hidden="true" className="h-10 w-10 text-green-700/35" />
            </div>
          )}
          {discount > 0 && (
            <span className="absolute top-2 left-2 badge-discount">
              {discount}% OFF
            </span>
          )}
          {outOfStock && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/60">
              <span className="rounded-lg bg-gray-800 px-3 py-1 text-xs font-semibold text-white">
                Sold out
              </span>
            </div>
          )}
        </div>
      </Link>

      <button
        onClick={() => toggleWishlist(product.id)}
        className="ds-focus-ring absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/80 bg-white/95 shadow-sm transition hover:scale-105 hover:bg-white"
        aria-label={isWishlisted(product.id) ? 'Remove from wishlist' : 'Add to wishlist'}
      >
        <Heart
          className={`h-4 w-4 ${
            isWishlisted(product.id)
              ? 'fill-red-500 text-red-500'
              : 'text-gray-400'
          }`}
        />
      </button>

      <div className="flex flex-1 flex-col p-3.5">
        <Link to={`/products/${product.id}`}>
          <h3 className="line-clamp-2 min-h-10 text-sm font-semibold leading-snug text-gray-900">
            {product.name}
          </h3>
        </Link>
        <p className="mt-1 truncate text-xs text-gray-500">
          {product.brand?.toLowerCase() === 'cake n gifts' && <span className="cng-veg-mini" aria-label="Vegetarian menu">●</span>} {product.option_label || product.unit || '1 item'} {product.brand && `· ${product.brand}`}
        </p>

        <div className="mt-2 flex min-h-5 items-center gap-1.5">
          {product.rating > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {product.rating}
            </span>
          )}
          {product.stock <= product.low_stock_threshold && product.stock > 0 && (
            <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700">
              Limited availability
            </span>
          )}
        </div>

        <div className="cng-card-buy mt-auto pt-2 flex items-end justify-between">
          <div>
            <div className="text-base font-extrabold tracking-tight text-gray-900">
              {formatPrice(product.price)}
            </div>
            {discount > 0 && (
              <div className="text-xs text-gray-400 line-through">
                {formatPrice(product.mrp)}
              </div>
            )}
          </div>

          {outOfStock ? (
            <span className="rounded-lg bg-gray-100 px-3 py-2 text-xs font-semibold text-gray-400">
              N/A
            </span>
          ) : inCart ? (
            <div className="flex items-center gap-1 rounded-xl bg-brand-green px-1 py-1">
              <button
                onClick={() => updateQty(product.id, inCart.quantity - 1)}
                className="flex h-6 w-6 items-center justify-center rounded text-white hover:bg-brand-green disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Decrease quantity"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[20px] text-center text-sm font-bold text-white">
                {inCart.quantity}
              </span>
              <button
                onClick={() => updateQty(product.id, inCart.quantity + 1)}
                disabled={inCart.quantity >= Math.min(product.stock, MAX_CART_QUANTITY)}
                className="flex h-6 w-6 items-center justify-center rounded text-white hover:bg-brand-green"
                aria-label="Increase quantity"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="relative">
              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={() => handleAdd(product)}
                className="flex min-h-9 items-center gap-1 rounded-lg btn-outline-cta px-3 py-1.5 text-xs font-extrabold transition"
                aria-label="Add to cart"
              >
                ADD <Plus className="h-3.5 w-3.5" />
              </motion.button>

              <div className={`add-confirm ${justAdded ? 'show' : ''}`} role="status" aria-hidden={!justAdded}>
                <Check className="h-4 w-4" />
                <span>Added</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
