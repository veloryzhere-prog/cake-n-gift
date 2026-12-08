import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Clock, Copy, Sparkles, Tag, TrendingUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Coupon, Offer } from '@/lib/types';
import ProductCard from '@/components/ProductCard';
import { useCatalog } from '@/lib/commerce';
import { isCampaignCurrent, isCampaignReadyForStorefront } from '@/lib/campaigns';
import { formatPrice } from '@/lib/utils';
import { useStore } from '@/store/StoreContext';

export default function Offers() {
  const { products, loading: catalogLoading, error: catalogError } = useCatalog();
  const { showToast } = useStore();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loadingPromotions, setLoadingPromotions] = useState(true);
  const [promotionError, setPromotionError] = useState('');

  useEffect(() => {
    let active = true;
    const loadPromotions = async () => {
      const [{ data: offerRows, error: offersError }, { data: couponRows, error: couponsError }] =
        await Promise.all([
          supabase
            .from('offers')
            .select('*')
            .eq('is_active', true)
            .eq('campaign_type', 'offer')
            .order('priority', { ascending: false }),
          supabase.from('coupons').select('*').eq('is_active', true).order('code'),
        ]);

      const queryError = offersError || couponsError;
      if (queryError) {
        console.error('Could not load active offers and coupons', queryError);
        if (active) setPromotionError('Offers and coupons could not be loaded. Please try again later.');
      } else if (active) {
        const today = new Date().toISOString().slice(0, 10);
        setOffers(((offerRows || []) as Offer[]).filter(
          (offer) => isCampaignCurrent(offer) && isCampaignReadyForStorefront(offer)
        ));
        setCoupons(((couponRows || []) as Coupon[]).filter(
          (coupon) =>
            coupon.used_count < coupon.usage_limit &&
            (!coupon.expiry || coupon.expiry >= today),
        ));
      }
    };

    void loadPromotions()
      .catch((cause: unknown) => {
        console.error('Could not load active offers and coupons', cause);
        if (active) setPromotionError('Offers and coupons could not be loaded. Please try again later.');
      })
      .finally(() => {
        if (active) setLoadingPromotions(false);
      });

    return () => { active = false; };
  }, []);

  const discounted = products
    .filter((product) => product.mrp > product.price && product.stock > 0)
    .slice(0, 10);

  const copyCoupon = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Coupon ${code} copied`);
    } catch (error) {
      console.error('Could not copy coupon code', error);
      showToast('Could not copy the coupon code. Please select it manually.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-600">Good things for your basket</p>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-950">Offers & Deals</h1>
        <p className="text-sm text-gray-500">Current store offers and discounts on available products.</p>
      </div>

      {promotionError && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {promotionError}
        </div>
      )}

      <section aria-labelledby="active-offers-heading">
        <h2 id="active-offers-heading" className="sr-only">Active store offers</h2>
        {loadingPromotions ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-52 animate-pulse rounded-2xl bg-gray-100" />)}
          </div>
        ) : offers.length === 0 ? (
          <p className="rounded-2xl bg-white p-6 text-sm text-gray-600 ring-1 ring-gray-100">There are no active offers right now. Check back soon.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {offers.map((offer, index) => (
              <motion.article
                key={offer.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.06 }}
                className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-green-700 to-green-900 p-5 text-white shadow-lg"
              >
                {offer.image && <img src={offer.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-20" />}
                <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/10" />
                <div className="relative">
                  {offer.badge && <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">{offer.badge}</span>}
                  <h3 className="mt-3 text-xl font-bold">{offer.title}</h3>
                  {offer.description && <p className="mt-1 text-sm opacity-90">{offer.description}</p>}
                  {offer.discount && <div className="mt-3 text-2xl font-bold">{offer.discount}</div>}
                  <Link
                    to={offer.cta_url || '/products'}
                    className="mt-4 inline-flex rounded-lg bg-white/20 px-4 py-2 text-xs font-semibold backdrop-blur-sm hover:bg-white/30"
                  >
                    {offer.cta_label || 'Shop now'}
                  </Link>
                </div>
              </motion.article>
            ))}
          </div>
        )}
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-green-600" />
          <h2 className="text-xl font-bold text-gray-900">Available discounted products</h2>
        </div>
        {catalogError ? (
          <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">Could not load products: {catalogError}</div>
        ) : catalogLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, index) => <div key={index} className="h-64 animate-pulse rounded-2xl bg-gray-100" />)}
          </div>
        ) : discounted.length === 0 ? (
          <p className="rounded-2xl bg-white p-5 text-sm text-gray-600 ring-1 ring-gray-100">No in-stock products have a current markdown.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {discounted.map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        )}
      </section>

      <section className="mt-10 rounded-3xl bg-gradient-to-br from-gray-900 to-gray-800 p-6 text-white md:p-8" aria-labelledby="available-coupons-heading">
        <div className="mb-4 flex items-center gap-2">
          <Tag className="h-5 w-5 text-green-400" />
          <h2 id="available-coupons-heading" className="text-xl font-bold">Available Coupons</h2>
        </div>
        {loadingPromotions ? (
          <div className="grid gap-4 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => <div key={index} className="h-28 animate-pulse rounded-2xl bg-white/10" />)}
          </div>
        ) : coupons.length === 0 ? (
          <p className="rounded-2xl bg-white/10 p-4 text-sm text-gray-300">There are no eligible active coupons right now.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {coupons.map((coupon) => (
              <article key={coupon.id} className="rounded-2xl bg-white/10 p-4 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="rounded-lg bg-white/20 px-3 py-1 font-mono text-sm font-bold tracking-wider">{coupon.code}</span>
                  <button type="button" onClick={() => void copyCoupon(coupon.code)} aria-label={`Copy coupon ${coupon.code}`} className="rounded-lg p-2 text-green-300 hover:bg-white/10">
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-3 text-sm text-gray-200">
                  {coupon.discount_type === 'percent'
                    ? `${coupon.discount_value}% off`
                    : `${formatPrice(coupon.discount_value)} off`}
                  {coupon.min_order > 0 ? ` on orders above ${formatPrice(coupon.min_order)}` : ''}
                </p>
                {coupon.discount_type === 'percent' && coupon.max_discount > 0 && (
                  <p className="mt-1 text-xs text-gray-400">Maximum discount {formatPrice(coupon.max_discount)}</p>
                )}
                {coupon.expiry && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-400">
                    <Clock className="h-3.5 w-3.5" /> Valid through {new Date(`${coupon.expiry}T00:00:00`).toLocaleDateString('en-IN')}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
        <p className="mt-4 flex items-center gap-1.5 text-xs text-gray-400">
          <Sparkles className="h-3.5 w-3.5" /> Coupon eligibility and final savings are verified by the store at checkout.
        </p>
      </section>
    </div>
  );
}
