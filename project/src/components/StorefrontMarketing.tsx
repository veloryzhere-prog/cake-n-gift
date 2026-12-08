import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, ArrowUpRight, Megaphone, Pause, Play, Sparkles, Tag, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Offer } from '@/lib/types';
import { isCampaignCurrent, isCampaignReadyForStorefront, safeCampaignUrl, shouldShowCampaignPopup } from '@/lib/campaigns';
import { useStore } from '@/store/StoreContext';
import { getCookieConsent } from '@/components/CookieConsent';

function CampaignLink({
  href,
  className,
  children,
  onClick,
}: {
  href: string;
  className: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  const safeHref = safeCampaignUrl(href);
  if (!safeHref) return null;

  if (safeHref.startsWith('/')) {
    return <Link to={safeHref} className={className} onClick={onClick}>{children}</Link>;
  }

  return (
    <a href={safeHref} target="_blank" rel="noopener noreferrer" className={className} onClick={onClick}>
      {children}
    </a>
  );
}

function CampaignImage({
  src,
  mobileSrc,
  alt,
  className,
}: {
  src: string | null;
  mobileSrc?: string | null;
  alt: string;
  className: string;
}) {
  const safeSrc = safeCampaignUrl(src);
  const safeMobileSrc = safeCampaignUrl(mobileSrc);
  if (!safeSrc && !safeMobileSrc) return null;
  return (
    <picture className={`block ${className}`}>
      {safeMobileSrc && <source media="(max-width: 639px)" srcSet={safeMobileSrc} />}
      <img src={safeSrc || safeMobileSrc || ''} alt={alt} className="h-full w-full object-cover" />
    </picture>
  );
}

export default function StorefrontMarketing() {
  const { pathname } = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const { userId, authReady } = useStore();
  const [campaigns, setCampaigns] = useState<Offer[]>([]);
  const [popup, setPopup] = useState<Offer | null>(null);
  const [handledPopupId, setHandledPopupId] = useState<string | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [isNewVisitor, setIsNewVisitor] = useState<boolean | null>(null);
  const [hasNoCompletedOrder, setHasNoCompletedOrder] = useState(false);
  const [audienceReady, setAudienceReady] = useState(false);
  const [activeAdIndex, setActiveAdIndex] = useState(0);
  const [rotationPaused, setRotationPaused] = useState(false);
  const [adInteracting, setAdInteracting] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const adViewRef = useRef<HTMLElement | null>(null);
  const secondaryObserversRef = useRef(new Map<string, IntersectionObserver>());
  const seenImpressionsRef = useRef(new Set<string>());


  const trackCampaignEvent = useCallback((campaign: Offer, eventType: 'impression' | 'click' | 'dismiss') => {
    if (!getCookieConsent()?.marketing) return;
    const randomId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
          const random = Math.random() * 16 | 0;
          return (character === 'x' ? random : (random & 0x3 | 0x8)).toString(16);
        });
    let sessionKey: string | null = null;
    try {
      sessionKey = sessionStorage.getItem('tds_marketing_session');
      if (!sessionKey) { sessionKey = randomId; sessionStorage.setItem('tds_marketing_session', sessionKey); }
    } catch { /* event remains useful without a browser session identifier */ }
    void supabase.rpc('record_marketing_campaign_event', {
      p_event_key: randomId, p_campaign_id: campaign.id, p_event_type: eventType,
      p_placement: campaign.placement || 'homepage_hero', p_session_key: sessionKey, p_metadata: {},
    }).then(({ error }) => { if (error) console.debug('Campaign event was not recorded', error.message); });
  }, []);

  const observeSecondaryImpression = (campaign: Offer, element: HTMLDivElement | null) => {
    const previous = secondaryObserversRef.current.get(campaign.id);
    if (!element) {
      previous?.disconnect();
      secondaryObserversRef.current.delete(campaign.id);
      return;
    }
    if (previous || seenImpressionsRef.current.has(campaign.id) || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
        seenImpressionsRef.current.add(campaign.id);
        trackCampaignEvent(campaign, 'impression');
        observer.disconnect();
        secondaryObserversRef.current.delete(campaign.id);
      }
    }, { threshold: [0.5] });
    secondaryObserversRef.current.set(campaign.id, observer);
    observer.observe(element);
  };

  useEffect(() => {
    try {
      const key = 'tds_storefront_visited_v1';
      const firstVisit = !localStorage.getItem(key);
      setIsNewVisitor(firstVisit);
      if (firstVisit) localStorage.setItem(key, '1');
    } catch {
      // Without persistent storage, do not classify a visitor as new.
      setIsNewVisitor(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const requiresOrderCheck = campaigns.some((campaign) => campaign.audience_rules?.preset === 'first_order_shoppers');
    if (!userId || !requiresOrderCheck) {
      setHasNoCompletedOrder(false);
      setAudienceReady(true);
      return () => { active = false; };
    }
    setAudienceReady(false);
    void supabase.from('orders').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'Delivered')
      .then(({ count, error }) => {
        if (!active) return;
        if (error) {
          console.warn('First-order campaign audience could not be checked; campaign will be hidden.', error.message);
          setHasNoCompletedOrder(false);
        } else {
          setHasNoCompletedOrder((count ?? 0) === 0);
        }
        setAudienceReady(true);
      });
    return () => { active = false; };
  }, [authReady, campaigns, userId]);

  useEffect(() => {
    let active = true;

    void supabase
      .from('offers')
      .select('*')
      .eq('is_active', true)
      .order('priority', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error('Failed to load storefront campaigns', error);
          return;
        }
        setCampaigns(((data || []) as Offer[]).filter(
          (campaign) => isCampaignCurrent(campaign) && isCampaignReadyForStorefront(campaign)
        ));
      });

    return () => {
      active = false;
    };
  }, []);

  const audienceCampaigns = useMemo(() => {
    if (!authReady || isNewVisitor === null || !audienceReady) return [];
    return campaigns.filter((campaign) => {
      const preset = campaign.audience_rules?.preset;
      if (!preset || preset === 'all_visitors') return true;
      if (preset === 'new_visitors') return isNewVisitor;
      if (preset === 'existing_customers') return Boolean(userId);
      if (preset === 'first_order_shoppers') return Boolean(userId) && hasNoCompletedOrder;
      return false;
    });
  }, [authReady, campaigns, hasNoCompletedOrder, isNewVisitor, audienceReady, userId]);

  const announcement = useMemo(
    () => audienceCampaigns.find((campaign) => campaign.campaign_type === 'announcement'),
    [audienceCampaigns]
  );
  const homepageAds = useMemo(
    () => audienceCampaigns.filter(
      (campaign) => campaign.campaign_type === 'ad' && (campaign.placement || 'homepage_hero') === 'homepage_hero'
    ),
    [audienceCampaigns]
  );
  const homepageAd = homepageAds[activeAdIndex];
  const secondaryAds = useMemo(
    () => audienceCampaigns.filter((campaign) => campaign.campaign_type === 'ad' && campaign.placement === 'homepage_secondary').slice(0, 2),
    [audienceCampaigns]
  );

  useEffect(() => {
    setActiveAdIndex((index) => (index >= homepageAds.length ? 0 : index));
  }, [homepageAds.length]);

  useEffect(() => {
    const element = adViewRef.current;
    if (!element || !homepageAd || pathname !== '/') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5) && !seenImpressionsRef.current.has(homepageAd.id)) {
        seenImpressionsRef.current.add(homepageAd.id);
        trackCampaignEvent(homepageAd, 'impression');
      }
    }, { threshold: [0.5] });
    observer.observe(element);
    return () => observer.disconnect();
  }, [homepageAd, pathname, trackCampaignEvent]);

  useEffect(() => {
    if (
      pathname !== '/'
      || homepageAds.length < 2
      || rotationPaused
      || adInteracting
      || prefersReducedMotion
    ) return;

    const timer = window.setInterval(() => {
      setActiveAdIndex((index) => (index + 1) % homepageAds.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [adInteracting, homepageAds.length, pathname, prefersReducedMotion, rotationPaused]);

  const showAd = (direction: -1 | 1) => {
    setActiveAdIndex((index) => (index + direction + homepageAds.length) % homepageAds.length);
  };

  useEffect(() => {
    if (pathname !== '/' || popup || handledPopupId) return;
    const featuredOffer = audienceCampaigns.find(
      (campaign) => campaign.campaign_type === 'offer' && campaign.popup_enabled
    );
    if (!featuredOffer) return;

    const timer = window.setTimeout(() => {
      setHandledPopupId(featuredOffer.id);
      if (shouldShowCampaignPopup(featuredOffer)) setPopup(featuredOffer);
    }, 850);
    return () => window.clearTimeout(timer);
  }, [audienceCampaigns, handledPopupId, pathname, popup]);

  useEffect(() => {
    if (!popup) return;
    trackCampaignEvent(popup, 'impression');
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { trackCampaignEvent(popup, 'dismiss'); setPopup(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popup, trackCampaignEvent]);

  useEffect(() => () => {
    secondaryObserversRef.current.forEach((observer) => observer.disconnect());
    secondaryObserversRef.current.clear();
  }, []);

  if (pathname === '/studio-preview') return null;

  return (
    <>
      {announcement && !announcementDismissed && (
        <div className="relative z-30 bg-[#113d2c] px-4 py-2.5 text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 pr-7 text-center text-xs font-semibold sm:text-sm">
            <Megaphone className="hidden h-4 w-4 shrink-0 text-amber-300 sm:block" />
            <span>{announcement.badge && <span className="mr-2 text-amber-300">{announcement.badge}</span>}{announcement.title}{announcement.description ? ` — ${announcement.description}` : ''}</span>
            {announcement.cta_url && (
              <CampaignLink href={announcement.cta_url} onClick={() => trackCampaignEvent(announcement, 'click')} className="inline-flex shrink-0 items-center gap-1 underline underline-offset-4">
                {announcement.cta_label || 'Explore'} <ArrowUpRight className="h-3.5 w-3.5" />
              </CampaignLink>
            )}
          </div>
          <button
            type="button"
            aria-label="Dismiss announcement"
            onClick={() => { trackCampaignEvent(announcement, 'dismiss'); setAnnouncementDismissed(true); }}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-white/70 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {pathname === '/' && homepageAd && (
        <section
          ref={adViewRef}
          className="mx-auto w-full max-w-7xl px-4 pt-3 sm:pt-5"
          aria-label="Featured promotions"
          aria-roledescription="carousel"
          onMouseEnter={() => setAdInteracting(true)}
          onMouseLeave={() => setAdInteracting(false)}
          onFocusCapture={() => setAdInteracting(true)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setAdInteracting(false);
          }}
          onTouchStart={(event) => {
            touchStartX.current = event.changedTouches[0]?.clientX ?? null;
          }}
          onTouchEnd={(event) => {
            const startX = touchStartX.current;
            const endX = event.changedTouches[0]?.clientX;
            touchStartX.current = null;
            if (startX === null || endX === undefined || homepageAds.length < 2) return;
            const distance = endX - startX;
            if (Math.abs(distance) > 48) showAd(distance < 0 ? 1 : -1);
          }}
        >
          <div className="relative overflow-hidden rounded-[1.5rem] bg-[#fff1e2] ring-1 ring-orange-100">
            <div className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full bg-orange-200/50 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-20 right-1/3 h-44 w-44 rounded-full bg-yellow-200/50 blur-2xl" />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={homepageAd.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${activeAdIndex + 1} of ${homepageAds.length}`}
                initial={prefersReducedMotion ? false : { opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, x: -16 }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.3 }}
                className="relative grid min-h-40 items-center gap-5 p-5 sm:grid-cols-[1fr_auto] sm:px-8 sm:py-6"
              >
                <div className="relative max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-orange-800 shadow-sm">
                    <Sparkles className="h-3.5 w-3.5 text-orange-500" /> {homepageAd.badge || 'Store spotlight'}
                  </span>
                  <h2 className="mt-2 text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">{homepageAd.title}</h2>
                  {homepageAd.description && <p className="mt-1 max-w-xl text-sm leading-relaxed text-slate-600">{homepageAd.description}</p>}
                  {homepageAd.cta_url && (
                    <CampaignLink href={homepageAd.cta_url} onClick={() => trackCampaignEvent(homepageAd, 'click')} className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#178b45] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#11763a]">
                      {homepageAd.cta_label || 'Shop this offer'} <ArrowRight className="h-4 w-4" />
                    </CampaignLink>
                  )}
                </div>
                {(homepageAd.image || homepageAd.mobile_image) ? (
                  <CampaignImage
                    src={homepageAd.image}
                    mobileSrc={homepageAd.mobile_image}
                    alt={homepageAd.creative_alt_text || homepageAd.title || ''}
                    className="h-28 w-44 overflow-hidden rounded-2xl shadow-md"
                  />
                ) : (
                  <motion.div
                    animate={prefersReducedMotion ? undefined : { y: [0, -4, 0], rotate: [0, 1, 0] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="relative hidden h-28 w-40 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-orange-200 via-amber-100 to-lime-100 shadow-sm sm:flex"
                    aria-hidden="true"
                  >
                    <div className="absolute -right-4 -top-6 h-24 w-24 rounded-full border-[12px] border-white/40" />
                    <div className="relative text-center">
                      <Sparkles className="mx-auto h-7 w-7 text-orange-600" />
                      <p className="mt-1 text-xs font-extrabold text-slate-800">Good things nearby</p>
                    </div>
                  </motion.div>
                )}
              </motion.div>
            </AnimatePresence>
            {homepageAds.length > 1 && (
              <div className="absolute bottom-3 right-3 flex items-center gap-1.5 sm:bottom-4 sm:right-5">
                <button
                  type="button"
                  aria-label="Previous promotion"
                  onClick={() => showAd(-1)}
                  className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-slate-700 shadow-sm transition hover:bg-white"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1" aria-label={`Promotion ${activeAdIndex + 1} of ${homepageAds.length}`}>
                  {homepageAds.map((ad, index) => (
                    <button
                      key={ad.id}
                      type="button"
                      aria-label={`Show promotion ${index + 1}`}
                      aria-current={index === activeAdIndex ? 'true' : undefined}
                      onClick={() => setActiveAdIndex(index)}
                      className={`h-2 rounded-full transition-all ${index === activeAdIndex ? 'w-5 bg-[#155d3c]' : 'w-2 bg-slate-400/60 hover:bg-slate-500'}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  aria-label="Next promotion"
                  onClick={() => showAd(1)}
                  className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-slate-700 shadow-sm transition hover:bg-white"
                >
                  <ArrowRight className="h-4 w-4" />
                </button>
                {!prefersReducedMotion && (
                  <button
                    type="button"
                    aria-label={rotationPaused ? 'Resume promotion rotation' : 'Pause promotion rotation'}
                    aria-pressed={rotationPaused}
                    onClick={() => setRotationPaused((paused) => !paused)}
                    className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-slate-700 shadow-sm transition hover:bg-white"
                  >
                    {rotationPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {pathname === '/' && secondaryAds.length > 0 && (
        <section className="mx-auto w-full max-w-7xl px-4 pt-3" aria-label="More store promotions">
          <div className="grid gap-3 sm:grid-cols-2">
            {secondaryAds.map((campaign) => (
              <div key={campaign.id} ref={(element) => observeSecondaryImpression(campaign, element)} className="relative flex min-h-28 items-center justify-between gap-4 overflow-hidden rounded-2xl border border-[#f1dfca] bg-[#fff7ed] p-4 sm:p-5">
                <div className="relative z-10 min-w-0">
                  <p className="text-[9px] font-extrabold uppercase tracking-[.15em] text-[#bd713a]">{campaign.badge || 'Store spotlight'}</p>
                  <h2 className="mt-1 text-sm font-extrabold text-[#29372d]">{campaign.title}</h2>
                  {campaign.description && <p className="mt-1 line-clamp-2 text-[11px] text-[#777f76]">{campaign.description}</p>}
                  {campaign.cta_url && <CampaignLink href={campaign.cta_url} onClick={() => trackCampaignEvent(campaign, 'click')} className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-[#237345]">{campaign.cta_label || 'Explore'} <ArrowUpRight size={12} /></CampaignLink>}
                </div>
                {(campaign.image || campaign.mobile_image) && <CampaignImage src={campaign.image} mobileSrc={campaign.mobile_image} alt={campaign.creative_alt_text || ''} className="h-20 w-24 shrink-0 overflow-hidden rounded-xl sm:h-24 sm:w-32" />}
              </div>
            ))}
          </div>
        </section>
      )}

      <AnimatePresence>
        {popup && (
          <motion.div
            className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/65 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) { trackCampaignEvent(popup, 'dismiss'); setPopup(null); }
            }}
          >
            <motion.section
              role="dialog"
              aria-modal="true"
              aria-labelledby="campaign-popup-title"
              className="relative w-full max-w-2xl overflow-hidden rounded-[2rem] bg-[#fffdf8] shadow-2xl shadow-black/30"
              initial={{ opacity: 0, y: 22, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            >
              <button
                type="button"
                aria-label="Close offer"
                onClick={() => { trackCampaignEvent(popup, 'dismiss'); setPopup(null); }}
                className="absolute right-4 top-4 z-10 rounded-full bg-white/90 p-2 text-slate-700 shadow-sm transition hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="grid sm:grid-cols-[0.9fr_1.1fr]">
                {popup.image || popup.mobile_image ? (
                  <CampaignImage
                    src={popup.image}
                    mobileSrc={popup.mobile_image}
                    alt={popup.creative_alt_text || popup.title || ''}
                    className="h-48 w-full sm:h-full sm:min-h-[22rem]"
                  />
                ) : (
                  <div className="relative flex min-h-44 items-center justify-center overflow-hidden bg-gradient-to-br from-[#0f5132] via-[#13834d] to-[#e58b39] p-8 sm:min-h-[22rem]">
                    <div className="absolute -left-12 -top-12 h-48 w-48 rounded-full border-[22px] border-white/10" />
                    <div className="absolute -bottom-16 -right-10 h-52 w-52 rounded-full bg-lime-300/20 blur-2xl" />
                    <div className="relative grid h-28 w-28 place-items-center rounded-full border border-white/40 bg-white/15 shadow-xl backdrop-blur">
                      <Tag className="h-12 w-12 text-white" />
                    </div>
                  </div>
                )}
                <div className="flex flex-col justify-center p-6 sm:p-9">
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.15em] text-amber-800">
                    <Sparkles className="h-3.5 w-3.5" /> {popup.badge || 'A special offer'}
                  </span>
                  <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-green-700">A little something for your basket</p>
                  <h2 id="campaign-popup-title" className="mt-2 text-3xl font-black leading-tight tracking-tight text-slate-950">
                    {popup.title}
                  </h2>
                  {popup.discount && <p className="mt-3 text-2xl font-extrabold text-[#d66b28]">{popup.discount}</p>}
                  {popup.description && <p className="mt-3 text-sm leading-relaxed text-slate-600">{popup.description}</p>}
                  <div className="mt-6 grid gap-2 sm:grid-cols-2">
                    <CampaignLink
                      href={popup.cta_url || '/offers'}
                      onClick={() => trackCampaignEvent(popup, 'click')}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#155d3c] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-green-900/15 transition hover:bg-[#104b30]"
                    >
                      {popup.cta_label || 'Shop this offer'} <ArrowRight className="h-4 w-4" />
                    </CampaignLink>
                    <button
                      type="button"
                      onClick={() => { trackCampaignEvent(popup, 'dismiss'); setPopup(null); }}
                      className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50"
                    >
                      Maybe later
                    </button>
                  </div>
                  <p className="mt-4 text-[11px] leading-relaxed text-slate-400">Offer availability and terms are confirmed at checkout.</p>
                </div>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
