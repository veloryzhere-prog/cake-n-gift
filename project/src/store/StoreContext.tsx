import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { CartItem, Product } from '@/lib/types';
import { capCartQuantity } from '@/lib/cartRules';

type Toast = { id: number; message: string; type: 'success' | 'error' | 'info' };

export type StaffRole = 'admin' | 'delivery' | 'manager' | 'staff' | 'billing' | 'developer' | null;

type StoreContextType = {
  cart: CartItem[];
  addToCart: (p: Product, qty?: number) => void;
  removeFromCart: (id: string) => void;
  updateQty: (id: string, qty: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartSubtotal: number;
  wishlist: string[];
  toggleWishlist: (id: string) => void;
  isWishlisted: (id: string) => boolean;
  toasts: Toast[];
  showToast: (message: string, type?: Toast['type']) => void;
  isCartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  userId: string | null;
  role: StaffRole;
  permissions: string[];
  hasPermission: (permissionKey: string) => boolean;
  refreshAccessContext: () => Promise<void>;
  accessError: string | null;
  authReady: boolean;
  signOut: () => Promise<void>;
  setManualSession: (uid: string, userRole: StaffRole) => void;
  recentSearches: string[];
  addRecentSearch: (q: string) => void;
};

const StoreContext = createContext<StoreContextType | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isCartOpen, setCartOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [role, setRole] = useState<StaffRole>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    try {
      const savedCart = localStorage.getItem('tds_cart');
      if (savedCart) setCart(JSON.parse(savedCart));
      const savedWish = localStorage.getItem('tds_wishlist');
      if (savedWish) setWishlist(JSON.parse(savedWish));
      const savedSearches = localStorage.getItem('tds_searches');
      if (savedSearches) setRecentSearches(JSON.parse(savedSearches));
    } catch {
      localStorage.removeItem('tds_cart');
      localStorage.removeItem('tds_wishlist');
      localStorage.removeItem('tds_searches');
    }

    let authRevision = 0;
    const hydrateAuthState = (session: Session | null) => {
      const currentRevision = ++authRevision;
      const uid = session?.user?.id ?? null;
      setAuthReady(false);
      setAccessError(null);
      setUserId(uid);

      if (!uid) {
        setRole(null);
        setPermissions([]);
        setAccessError(null);
        setAuthReady(true);
        return;
      }

      void (async () => {
        // RBAC remains authoritative: an RPC error never grants permissions.
        // It is surfaced to the protected route instead of silently redirecting
        // the signed-in administrator to the storefront.
        try {
          const { data: accessData, error: accessRpcError } = await supabase.rpc('get_my_access_context');
          if (currentRevision !== authRevision) return;
          if (accessRpcError) throw accessRpcError;

          const access = (accessData || {}) as { active?: boolean; legacy_role?: string | null; permissions?: unknown };
          setRole(access.active && access.legacy_role ? access.legacy_role as StaffRole : null);
          setPermissions(access.active && Array.isArray(access.permissions)
            ? access.permissions.filter((value): value is string => typeof value === 'string')
            : []);
          setAccessError(null);
        } catch (error) {
          if (currentRevision !== authRevision) return;
          console.error('Could not load the signed-in access context', error);
          setRole(null);
          setPermissions([]);
          setAccessError('The server could not verify this account’s staff permissions. Confirm that the latest staff/RBAC database migrations are applied and that the Supabase project is reachable, then retry.');
        } finally {
          // Do not keep the whole admin route behind a spinner while the
          // unrelated customer wishlist request is loading.
          if (currentRevision === authRevision) setAuthReady(true);
        }

        try {
          const { data: wish, error: wishlistError } = await supabase
            .from('wishlist')
            .select('product_id')
            .eq('user_id', uid);
          if (currentRevision !== authRevision) return;
          if (wishlistError) {
            console.error('Could not load the signed-in user wishlist', wishlistError);
          } else if (wish) {
            setWishlist(wish.map((item) => item.product_id));
          }
        } catch (error) {
          if (currentRevision === authRevision) console.error('Could not load the signed-in user wishlist', error);
        }
      })();
    };

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      hydrateAuthState(session);
    });
    return () => {
      authRevision += 1;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem('tds_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (!userId) localStorage.setItem('tds_wishlist', JSON.stringify(wishlist));
  }, [wishlist, userId]);

  useEffect(() => {
    localStorage.setItem('tds_searches', JSON.stringify(recentSearches));
  }, [recentSearches]);

  const showToast = useCallback((message: string, type: Toast['type'] = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2500);
  }, []);

  const addToCart = (p: Product, qty = 1) => {
    if (!Number.isInteger(qty) || qty < 1) {
      showToast('Choose a valid product quantity.', 'error');
      return;
    }

    const currentQuantity = cart.find((item) => item.product.id === p.id)?.quantity ?? 0;
    const nextQuantity = capCartQuantity(currentQuantity + qty, p.stock);
    if (nextQuantity === currentQuantity) {
      showToast(p.stock <= 0 ? 'This product is out of stock.' : `Only ${p.stock} available.`, 'error');
      return;
    }
    if (nextQuantity < currentQuantity) {
      setCart((prev) => prev.flatMap((item) => {
        if (item.product.id !== p.id) return [item];
        return nextQuantity > 0 ? [{ product: p, quantity: nextQuantity }] : [];
      }));
      showToast(`Stock changed. ${p.name} quantity was adjusted to ${nextQuantity}.`, 'info');
      return;
    }

    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === p.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === p.id
            ? { product: p, quantity: capCartQuantity(i.quantity + qty, p.stock) }
            : i
        );
      }
      return [...prev, { product: p, quantity: capCartQuantity(qty, p.stock) }];
    });
    showToast(nextQuantity < currentQuantity + qty
      ? `Added ${nextQuantity - currentQuantity}. Only ${p.stock} available.`
      : `${p.name} added to cart`);
  };

  const removeFromCart = (id: string) =>
    setCart((prev) => prev.filter((i) => i.product.id !== id));

  const updateQty = (id: string, qty: number) => {
    if (qty <= 0) return removeFromCart(id);
    const item = cart.find((cartItem) => cartItem.product.id === id);
    if (!item) return;
    const nextQuantity = capCartQuantity(qty, item.product.stock);
    if (nextQuantity === 0) {
      removeFromCart(id);
      showToast(`${item.product.name} is out of stock and was removed.`, 'error');
      return;
    }
    if (nextQuantity === item.quantity) {
      showToast(`Only ${item.product.stock} available.`, 'error');
      return;
    }
    setCart((prev) =>
      prev.map((i) => (i.product.id === id ? { ...i, quantity: nextQuantity } : i))
    );
    if (nextQuantity < qty) showToast(`Quantity updated to ${nextQuantity}; only ${item.product.stock} available.`);
  };

  const clearCart = () => setCart([]);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartSubtotal = cart.reduce(
    (s, i) => s + i.product.price * i.quantity,
    0
  );

  const toggleWishlist = async (id: string) => {
    if (userId) {
      if (wishlist.includes(id)) {
        const { error } = await supabase.from('wishlist').delete().eq('user_id', userId).eq('product_id', id);
        if (error) throw error;
        setWishlist((w) => w.filter((x) => x !== id));
        showToast('Removed from wishlist', 'info');
      } else {
        const { error } = await supabase.from('wishlist').insert({ user_id: userId, product_id: id });
        if (error) throw error;
        setWishlist((w) => [...w, id]);
        showToast('Added to wishlist');
      }
    } else {
      setWishlist((w) =>
        w.includes(id) ? w.filter((x) => x !== id) : [...w, id]
      );
      showToast(
        wishlist.includes(id) ? 'Removed from wishlist' : 'Added to wishlist',
        wishlist.includes(id) ? 'info' : 'success'
      );
    }
  };

  const isWishlisted = (id: string) => wishlist.includes(id);

  const addRecentSearch = useCallback((q: string) => {
    if (!q.trim()) return;
    setRecentSearches((prev) =>
      [q, ...prev.filter((s) => s !== q)].slice(0, 6)
    );
  }, []);

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore sign-out errors for local admin sessions
    }
    setUserId(null);
    setRole(null);
    setPermissions([]);
    setAccessError(null);
    setAuthReady(true);
    localStorage.removeItem('tds_admin_session');
  };

  const setManualSession = (uid: string, userRole: StaffRole) => {
    if (!import.meta.env.DEV) return;
    setUserId(uid);
    setRole(userRole);
    setPermissions([]);
    setAccessError(null);
    setAuthReady(true);
  };

  return (
    <StoreContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQty,
        clearCart,
        cartCount,
        cartSubtotal,
        wishlist,
        toggleWishlist,
        isWishlisted,
        toasts,
        showToast,
        isCartOpen,
        setCartOpen,
        userId,
        role,
        permissions,
        hasPermission: (permissionKey: string) => permissions.includes(permissionKey),
        refreshAccessContext: async () => {
          setAccessError(null);
          const { data, error } = await supabase.rpc('get_my_access_context');
          if (error) {
            setPermissions([]);
            setRole(null);
            setAccessError('The server could not verify this account’s staff permissions. Confirm that the latest staff/RBAC database migrations are applied and that the Supabase project is reachable, then retry.');
            throw error;
          }
          const access = (data || {}) as { active?: boolean; legacy_role?: string | null; permissions?: unknown };
          setRole(access.active && access.legacy_role ? access.legacy_role as StaffRole : null);
          setPermissions(access.active && Array.isArray(access.permissions)
            ? access.permissions.filter((value): value is string => typeof value === 'string')
            : []);
          setAccessError(null);
        },
        accessError,
        authReady,
        signOut,
        setManualSession,
        recentSearches,
        addRecentSearch,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
