import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, Minus, ShoppingBag, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '@/store/StoreContext';
import { formatPrice } from '@/lib/utils';
import { useDevSettings } from '@/lib/useStoreConfig';
import { MAX_CART_QUANTITY } from '@/lib/cartRules';
import BasketSuggestions from '@/components/BasketSuggestions';
import { foodImage } from '@/lib/foodBrand';

export default function CartDrawer() {
  const {
    cart,
    isCartOpen,
    setCartOpen,
    updateQty,
    removeFromCart,
    cartSubtotal,
  } = useStore();
  const navigate = useNavigate();
  const { settings, loading: settingsLoading, error: settingsError } = useDevSettings();

  const deliveryFeeSetting = Number(settings.delivery_fee ?? 0);
  const freeDeliveryThreshold = Number(settings.free_delivery_threshold ?? 199);
  const deliveryFee = cartSubtotal >= freeDeliveryThreshold || cartSubtotal === 0 ? 0 : deliveryFeeSetting;
  const total = cartSubtotal + deliveryFee;
  const remaining = Math.max(0, freeDeliveryThreshold - cartSubtotal);

  const storeAccepting = settings.store_status === 'open';
  const handleCheckout = () => {
    setCartOpen(false);
    navigate('/checkout');
  };

  return (
    <AnimatePresence>
      {isCartOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCartOpen(false)}
            className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm"
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 250 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-drawer-heading"
            className="cart-drawer fixed right-0 top-0 z-[80] flex h-full w-full max-w-md flex-col surface"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-green-600" />
                <h2 id="cart-drawer-heading" className="font-bold text-gray-900">Your basket</h2>
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">
                  {cart.length}
                </span>
              </div>
              <button onClick={() => setCartOpen(false)} aria-label="Close cart" className="rounded-lg p-1.5 hover:bg-gray-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-green-50">
                  <ShoppingBag className="h-12 w-12 text-green-300" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-800">Your cart is waiting for some goodies!</h3>
                  <p className="mt-1 text-sm text-gray-500">Add some products to get started.</p>
                </div>
                <Link
                  to="/products"
                  onClick={() => setCartOpen(false)}
                  className="rounded-xl btn-cta px-6 py-2.5 text-sm font-semibold shadow-sm"
                >
                  Start Shopping
                </Link>
              </div>
            ) : (
              <>
                {/* Free delivery bar */}
                {settingsError ? (
                  <div role="alert" className="bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
                    Delivery pricing is unavailable. Reload the store before checkout.
                  </div>
                ) : settingsLoading ? (
                  <div className="bg-gray-50 px-4 py-2 text-center text-xs text-gray-600">
                    Checking delivery pricing…
                  </div>
                ) : remaining > 0 ? (
                  <div className="bg-green-50 px-4 py-2 text-center text-xs text-green-700">
                    Add <span className="font-bold">{formatPrice(remaining)}</span> towards the standard free-delivery threshold
                  </div>
                ) : (
                  <div className="bg-green-50 px-4 py-2 text-center text-xs font-medium text-green-700">
                    Standard free-delivery threshold reached. Final fees depend on your address.
                  </div>
                )}

                {/* Items */}
                <div className="flex-1 overflow-y-auto px-4 py-3">
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div key={item.product.id} className="flex gap-3 rounded-xl bg-gray-50 p-3">
                        <img
                          src={item.product.image || foodImage(item.product.name) || '/cng/logo.webp'}
                          alt={item.product.image ? item.product.name : 'Illustrative menu image'}
                          className="h-16 w-16 rounded-lg object-cover bg-white"
                        />
                        <div className="flex-1">
                          <h4 className="text-sm font-semibold text-gray-900 line-clamp-1">
                            {item.product.name}
                          </h4>
                          <p className="text-xs text-gray-500">{item.product.unit}</p>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="font-bold text-gray-900">
                              {formatPrice(item.product.price)}
                            </span>
                            <div className="flex items-center gap-2">
                              <div className="flex items-center gap-1 rounded-lg bg-white ring-1 ring-gray-200">
                                <button
                                  onClick={() => updateQty(item.product.id, item.quantity - 1)}
                                  className="flex h-7 w-7 items-center justify-center text-gray-600 hover:text-green-600"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="min-w-[20px] text-center text-sm font-bold">
                                  {item.quantity}
                                </span>
                                <button
                                  onClick={() => updateQty(item.product.id, item.quantity + 1)}
                                  disabled={item.quantity >= Math.min(item.product.stock, MAX_CART_QUANTITY)}
                                  className="flex h-7 w-7 items-center justify-center text-gray-600 hover:text-green-600 disabled:cursor-not-allowed disabled:opacity-40"
                                  aria-label={`Increase ${item.product.name} quantity`}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                              <button
                                onClick={() => removeFromCart(item.product.id)}
                                className="text-gray-400 hover:text-red-500"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <BasketSuggestions/>
                </div>

                {/* Summary */}
                <div className="border-t border-gray-100 px-4 py-3 space-y-1.5">
                  <div className="flex justify-between text-sm text-gray-600">
                    <span>Subtotal</span>
                    <span>{formatPrice(cartSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-sm text-gray-600">
                    <span>Estimated delivery fee</span>
                    <span>{settingsError ? 'Unavailable' : settingsLoading ? 'Checking…' : deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between border-t border-gray-100 pt-1.5 text-base font-bold text-gray-900">
                    <span>Estimated total</span>
                    <span>{settingsError ? 'Unavailable' : settingsLoading ? 'Checking…' : formatPrice(total)}</span>
                  </div>
                </div>
                <p className="px-4 pb-2 text-xs text-gray-500">
                  {!settingsLoading && !settingsError && !storeAccepting ? (settings.store_status_message || 'Direct ordering is not available at the moment.') : 'Apply eligible coupons during checkout. Discounts and final totals are verified by the store.'}
                </p>

                {/* Actions */}
                <div className="border-t border-gray-100 p-4 flex gap-2">
                  <Link
                    to="/products"
                    onClick={() => setCartOpen(false)}
                    className="flex-1 rounded-xl border border-gray-200 py-3 text-center text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Continue Shopping
                  </Link>
                  <button
                    onClick={handleCheckout}
                    disabled={settingsLoading || Boolean(settingsError) || !storeAccepting}
                    className="flex-1 rounded-xl btn-cta py-3 text-sm font-semibold shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Checkout
                  </button>
                </div>
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
