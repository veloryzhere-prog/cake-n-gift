import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Search,
  ShoppingCart,
  Heart,
  User,
  Menu,
  X,
  Home,
  Grid3x3,
  Package,
} from 'lucide-react';
import { useStore } from '@/store/StoreContext';

import BrandLogo from '@/components/BrandLogo';
import DeliveryLocationSelector from '@/components/DeliveryLocationSelector';

export default function Navbar() {
  const { cartCount, setCartOpen, wishlist, userId, recentSearches } = useStore();
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [search, setSearch] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (search.trim()) {
      navigate(`/search?q=${encodeURIComponent(search.trim())}`);
      setShowSearch(false);
      setMobileMenu(false);
    }
  };

  const navLinks = [
    { to: '/', label: 'Home' },
    { to: '/products', label: 'Menu' },
    { to: '/offers', label: 'Offers' },
    { to: '/custom-cake', label: 'Custom cakes' },
    { to: '/products?sort=bestseller', label: 'Popular' },
  ];

  return (
    <>
      <motion.header
        initial={{ y: -80 }}
        animate={{ y: 0 }}
        className={`sticky top-0 z-50 app-header transition-all ${
          scrolled ? 'app-header-scrolled' : 'app-header-normal'
        }`}
      >
        <div className="mx-auto max-w-7xl px-4">
          <div className="flex items-center gap-4">
            {/* Logo */}
            <BrandLogo
              variant="wordmark"
              className="hidden sm:flex h-12 w-[184px] shrink-0 items-center"
              imageClassName="max-h-full w-full object-contain object-left"
            />
            <BrandLogo
              variant="mark"
              className="flex sm:hidden h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white p-0.5 shadow-sm"
              imageClassName="h-full w-full object-cover"
            />

            <DeliveryLocationSelector className="hidden shrink-0 rounded-lg px-2 py-1 lg:flex" />

            {/* Search desktop */}
            <form onSubmit={handleSearch} className="hidden md:flex flex-1 max-w-xl">
              <div className="relative w-full">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search Cake n Gifts"
                  placeholder="Search cakes, pizzas, burgers, pastries…"
                  className="ds-input w-full bg-white py-2.5 pl-10 pr-4 text-sm"
                />
              </div>
            </form>

            {/* Right actions */}
            <div className="flex items-center gap-1 sm:gap-2 ml-auto">
              {/* Store status */}
              <div className="hidden xl:flex items-center gap-1.5 rounded-full bg-green-50 px-3 py-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    'bg-orange-500'
                  }`}
                />
                <span className="text-xs font-medium text-green-700">
                  Jainamore
                </span>
              </div>

              <Link
                to={userId ? '/account' : '/login'}
                className="hidden sm:flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 transition"
              >
                <User className="h-4 w-4" />
                <span className="hidden lg:inline">
                  {userId ? 'Account' : 'Login'}
                </span>
              </Link>

              <Link
                to="/wishlist"
                className="relative flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 transition"
              >
                <Heart className="h-5 w-5" />
                {wishlist.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-orange-400 text-[10px] font-bold text-white">
                    {wishlist.length}
                  </span>
                )}
              </Link>

              <button
                onClick={() => setCartOpen(true)}
                aria-label={`Open cart${cartCount > 0 ? `, ${cartCount} items` : ''}`}
                className="relative flex items-center gap-1.5 rounded-lg bg-brand-green px-3 py-2 text-sm font-semibold text-white hover:bg-orange-800 transition shadow-sm"
              >
                <ShoppingCart className="h-5 w-5" />
                <span className="hidden sm:inline">Cart</span>
                <AnimatePresence initial={false}>
                  {cartCount > 0 && (
                    <motion.span
                      key={cartCount}
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.7, opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-400 px-1 text-[10px] font-bold text-white"
                    >
                      {cartCount}
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>

              <button
                onClick={() => setMobileMenu(!mobileMenu)}
                aria-label={mobileMenu ? 'Close menu' : 'Open menu'}
                aria-expanded={mobileMenu}
                className="md:hidden flex items-center rounded-lg p-2 text-gray-700 hover:bg-gray-100"
              >
                {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <div className="mt-2 lg:hidden">
            <DeliveryLocationSelector className="w-full rounded-xl bg-white px-3 py-2" />
          </div>

          {/* Nav links desktop */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1 mt-2">
            {navLinks.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:text-brand-green hover:bg-brand-green-50 transition"
              >
                {l.label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Mobile menu */}
        {mobileMenu && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className="md:hidden border-t border-gray-100 bg-white px-4 py-3"
          >
            <form onSubmit={handleSearch} className="mb-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search the food menu"
                  placeholder="Search cakes, pizzas, burgers…"
                  className="ds-input w-full bg-white py-2.5 pl-10 pr-4 text-sm"
                />
              </div>
            </form>
            <div className="flex flex-col gap-1">
              {navLinks.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  onClick={() => setMobileMenu(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-green-50"
                >
                  {l.label}
                </Link>
              ))}
              <Link
                to="/wishlist"
                onClick={() => setMobileMenu(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-green-50"
              >
                Wishlist
              </Link>
              <Link
                to={userId ? '/account' : '/login'}
                onClick={() => setMobileMenu(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-green-50"
              >
                {userId ? 'My Account' : 'Login / Signup'}
              </Link>
            </div>
          </motion.div>
        )}
      </motion.header>

      {/* Mobile bottom nav */}
      <nav aria-label="Mobile navigation" className="mobile-bottom-nav md:hidden fixed bottom-0 left-0 right-0 z-[55] flex items-center justify-around border-t border-gray-200 bg-white/95 backdrop-blur-md py-2 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
        <NavLink to="/" end className={({ isActive }) => `flex min-w-12 flex-col items-center gap-0.5 ${isActive ? 'text-brand-green' : 'text-gray-600'}`}>
          <Home className="h-5 w-5" />
          <span className="text-[10px] font-medium">Home</span>
        </NavLink>
        <NavLink to="/products" className={({ isActive }) => `flex min-w-12 flex-col items-center gap-0.5 ${isActive ? 'text-green-700' : 'text-gray-600'}`}>
          <Grid3x3 className="h-5 w-5" />
          <span className="text-[10px] font-medium">Categories</span>
        </NavLink>
        <button
          onClick={() => setShowSearch(true)}
          aria-label="Search products"
          aria-expanded={showSearch}
          className={`flex min-w-12 flex-col items-center gap-0.5 ${showSearch ? 'text-green-700' : 'text-gray-600'}`}
        >
          <Search className="h-5 w-5" />
          <span className="text-[10px] font-medium">Search</span>
        </button>
        <NavLink to="/orders" className={({ isActive }) => `flex min-w-12 flex-col items-center gap-0.5 ${isActive ? 'text-green-700' : 'text-gray-600'}`}>
          <Package className="h-5 w-5" />
          <span className="text-[10px] font-medium">Orders</span>
        </NavLink>
        <NavLink
          to={userId ? '/account' : '/login'}
          className={({ isActive }) => `flex min-w-12 flex-col items-center gap-0.5 ${isActive ? 'text-green-700' : 'text-gray-600'}`}
        >
          <User className="h-5 w-5" />
          <span className="text-[10px] font-medium">Account</span>
        </NavLink>
      </nav>

      {/* Mobile search overlay */}
      <AnimatePresence>
        {showSearch && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="md:hidden fixed inset-0 z-[60] bg-black/35"
          onClick={() => setShowSearch(false)}
          role="presentation"
        >
          <motion.div
            initial={{ y: -24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -16, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0.75, 0.25, 1] }}
            className="rounded-b-3xl border-b border-gray-100 bg-white p-4 shadow-lg"
            role="dialog"
            aria-modal="true"
            aria-label="Search products"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setShowSearch(false);
            }}
          >
            <div className="flex items-center gap-2">
              <form onSubmit={handleSearch} className="min-w-0 flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
                  <input
                    autoFocus
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="What are you looking for today?"
                    className="ds-input w-full bg-white py-3 pl-11 pr-4 text-sm"
                  />
                </div>
              </form>
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setShowSearch(false)}
                className="rounded-lg p-2 text-gray-600 hover:bg-gray-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {recentSearches.length > 0 ? recentSearches.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    navigate(`/search?q=${encodeURIComponent(s)}`);
                    setShowSearch(false);
                  }}
                  className="rounded-full bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700"
                >
                  {s}
                </button>
              )) : (
                <p className="w-full text-xs text-gray-500">Search products and brands available in the store catalog.</p>
              )}
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
