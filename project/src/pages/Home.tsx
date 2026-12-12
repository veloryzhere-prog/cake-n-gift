import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useEffect, useState, type MouseEvent, type CSSProperties } from 'react';
import {
  ShoppingBag,
  ArrowRight,
  AlertTriangle,
  Truck,
  Banknote,
  Clock,
  Heart,
  Star,
  Phone,
  Navigation,
  MapPin,
  Sparkles,
  Package,
  Headphones,
  Award,
  CheckCircle2,
  Cake, Pizza, Sandwich,
  Apple,
  Milk,
  Croissant,
  CupSoda,
  SprayCan,
  House,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Offer, ProductCollection, Review } from '@/lib/types';
import { useStoreSettings, useDevSettings } from '@/lib/useStoreConfig';
import { useHomepageSections, type HomepageSection } from '@/lib/useDeveloperCMS';
import { useManagedImage } from '@/lib/useImageSlots';
import ProductCard from '@/components/ProductCard';
import { foodImage } from '@/lib/foodBrand';
import FoodDiscovery from '@/components/FoodDiscovery';
import EditorialFoodHero from '@/components/EditorialFoodHero';
import EditorialMenu from '@/components/EditorialMenu';
import { discountPercent, formatPrice } from '@/lib/utils';
import { getPublishedCollections, useCatalog } from '@/lib/commerce';
import { isCampaignCurrent, isCampaignReadyForStorefront } from '@/lib/campaigns';

function getCategoryIcon(name: string): LucideIcon {
  const category = name.toLowerCase();
  if (/cake|pastry|dessert/.test(category)) return Cake;
  if (/pizza/.test(category)) return Pizza;
  if (/burger|sandwich/.test(category)) return Sandwich;
  if (/fruit|vegetable|produce|fresh/.test(category)) return Apple;
  if (/dairy|milk|cheese/.test(category)) return Milk;
  if (/bakery|bread|biscuit|snack/.test(category)) return Croissant;
  if (/beverage|drink|juice|water/.test(category)) return CupSoda;
  if (/personal|beauty|care/.test(category)) return SprayCan;
  if (/household|clean|home/.test(category)) return House;
  return ShoppingBag;
}

export default function Home() {
  const { products, categories, loading: catalogLoading, error: catalogError } = useCatalog();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [collections, setCollections] = useState<ProductCollection[]>([]);
  const [extrasLoading, setExtrasLoading] = useState(true);
  const { settings } = useStoreSettings();
  const { settings: devSettings } = useDevSettings();
  const { sections: publishedSections } = useHomepageSections();
  const [previewSections, setPreviewSections] = useState<HomepageSection[] | null>(null);
  const [previewSelectedId, setPreviewSelectedId] = useState<string | null>(null);
  const [publishedBuilderDoc, setPublishedBuilderDoc] = useState<Record<string, unknown> | null>(null);
  const [builderSlide, setBuilderSlide] = useState<Record<string, number>>({});
  const [builderPlay, setBuilderPlay] = useState<string | null>(null);
  const isStudioPreview = typeof window !== 'undefined' && window.location.pathname === '/studio-preview';
  const sections = isStudioPreview && previewSections ? previewSections : publishedSections;
  const motionConfigFor = (sectionId: string) => {
    const config = sections.find((item) => item.id === sectionId)?.config || {};
    const animation = config.animation && typeof config.animation === 'object' ? config.animation as Record<string, unknown> : {};
    return { enabled: animation.enabled !== false && Boolean(animation.preset || animation.enabled), preset: String(animation.preset || 'fade-up'), duration: Math.min(5000, Math.max(100, Number(animation.duration ?? 700))), delay: Math.min(10000, Math.max(0, Number(animation.delay ?? 0))), easing: String(animation.easing || 'ease-out'), repeat: Number(animation.repeat ?? 1), trigger: String(animation.trigger || 'load') };
  };
  const motionStyleFor = (sectionId: string) => {
    const motionConfig = motionConfigFor(sectionId);
    const names: Record<string, string> = { fade: 'tdsFade', 'fade-up': 'tdsFadeUp', 'fade-down': 'tdsFadeDown', 'slide-left': 'tdsSlideLeft', 'slide-right': 'tdsSlideRight', zoom: 'tdsZoom', pop: 'tdsPop', blur: 'tdsBlur', reveal: 'tdsReveal' };
    if (!motionConfig.enabled || motionConfig.preset === 'none' || !names[motionConfig.preset]) return {};
    return { animationName: names[motionConfig.preset], animationDuration: `${motionConfig.duration}ms`, animationDelay: `${motionConfig.delay}ms`, animationTimingFunction: motionConfig.easing, animationIterationCount: motionConfig.repeat < 0 ? 'infinite' : String(Math.min(10, Math.max(1, motionConfig.repeat))), animationFillMode: 'both' as const, animationPlayState: motionConfig.trigger === 'scroll' && !isStudioPreview ? 'paused' as const : 'running' as const };
  };
  const { url: heroImageUrl } = useManagedImage('HOME_HERO', '/cng/hero-food.webp');

  useEffect(() => {
    if (!isStudioPreview) return;
    const receiveDraft = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent || !event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'tds:studio-preview:update' && Array.isArray(event.data.sections) && event.data.sections.length <= 40) {
        setPreviewSections(event.data.sections as HomepageSection[]);
        setPreviewSelectedId(typeof event.data.selectedId === 'string' ? event.data.selectedId : null);
      }
      if (event.data.type === 'tds:studio-preview:select' && typeof event.data.selectedId === 'string') {
        setPreviewSelectedId(event.data.selectedId);
      }
      if (event.data.type === 'tds:studio-preview:replay' && typeof event.data.selectedId === 'string') {
        const target = document.querySelector<HTMLElement>(`[data-cms-section="${CSS.escape(event.data.selectedId)}"]`);
        if (target) {
          const animationName = target.style.animationName;
          target.style.animationName = 'none';
          void target.offsetWidth;
          target.style.animationName = animationName;
        }
      }
    };
    window.addEventListener('message', receiveDraft);
    window.parent.postMessage({ type: 'tds:studio-preview:ready' }, window.location.origin);
    return () => window.removeEventListener('message', receiveDraft);
  }, [isStudioPreview]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-cms-motion-trigger="scroll"]'));
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) {
        const node = entry.target as HTMLElement;
        node.dataset.motionVisible = 'true';
        node.style.animationPlayState = 'running';
        observer.unobserve(node);
      }
    }), { threshold: 0.12 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [sections, isStudioPreview]);

  const handleStudioPreviewClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!isStudioPreview) return;
    const target = event.target as HTMLElement;
    const sectionElement = target.closest<HTMLElement>('[data-cms-section]');
    const sectionId = sectionElement?.dataset.cmsSection;
    const field = target.closest<HTMLElement>('[data-cms-field]')?.dataset.cmsField;
    if (sectionId) {
      event.preventDefault();
      window.parent.postMessage({ type: 'tds:studio-preview:selected', selectedId: sectionId, field }, window.location.origin);
    }
    const link = target.closest('a');
    if (link) event.preventDefault();
  };

  useEffect(() => {
    if (isStudioPreview) return;
    let alive = true;
    (async () => {
      const { data: page } = await supabase.from('cms_pages').select('published_version_id').eq('page_key', 'home').maybeSingle();
      if (!page?.published_version_id) return;
      const { data: version } = await supabase.from('cms_page_versions').select('content').eq('id', page.published_version_id).maybeSingle();
      const doc = (version?.content as Record<string, unknown> | null)?.builderDocument;
      if (alive && doc && typeof doc === 'object' && (doc as Record<string, unknown>).version === 1) setPublishedBuilderDoc(doc as Record<string, unknown>);
    })().catch((error) => console.error('Failed to load published visual page document', error));
    return () => { alive = false; };
  }, [isStudioPreview]);

  useEffect(() => {
    if (!publishedBuilderDoc || typeof IntersectionObserver === 'undefined') return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-builder-scroll]'));
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) {
        const node = entry.target as HTMLElement;
        node.dataset.builderVisible = 'true';
        node.style.animationPlayState = 'running';
        observer.unobserve(node);
      }
    }), { threshold: 0.12 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [publishedBuilderDoc]);

  useEffect(() => {
    if (!publishedBuilderDoc) return;
    const elements = Array.isArray(publishedBuilderDoc.elements) ? publishedBuilderDoc.elements as Array<Record<string, unknown>> : [];
    const sliders = elements.filter((element) => element.type === 'ad_slider' && (element.content as Record<string, unknown> | undefined)?.autoplay !== false);
    if (!sliders.length) return;
    const timer = window.setInterval(() => setBuilderSlide((current) => {
      const next = { ...current };
      sliders.forEach((element) => {
        const slides = (element.content as Record<string, unknown> | undefined)?.slides;
        if (Array.isArray(slides) && slides.length > 1) next[String(element.id)] = ((current[String(element.id)] || 0) + 1) % slides.length;
      });
      return next;
    }), 3500);
    return () => window.clearInterval(timer);
  }, [publishedBuilderDoc]);

  useEffect(() => {
    let active = true;
    getPublishedCollections().then((rows) => { if (active) setCollections(rows); }).catch((error) => console.error('Failed to load featured product collections', error));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    (async () => {
      const [{ data: offs, error: offersError }, { data: revs, error: reviewsError }] =
        await Promise.all([
          supabase.from('offers').select('*').eq('is_active', true).eq('campaign_type', 'offer'),
          supabase.from('reviews').select('*').eq('is_demo', false).limit(6),
        ]);
      if (offersError) console.error('Failed to load homepage offers', offersError);
      if (reviewsError) console.error('Failed to load homepage reviews', reviewsError);
      setOffers(((offs || []) as Offer[]).filter(
        (offer) => isCampaignCurrent(offer) && isCampaignReadyForStorefront(offer)
      ));
      setReviews(revs || []);
      setExtrasLoading(false);
    })();
  }, []);
  const loading = catalogLoading || extrasLoading;

  const bestSellers = products.filter((p) => p.is_bestseller).slice(0, 10);
  const dealProducts = products
    .filter((p) => p.mrp > p.price && p.stock > 0)
    .sort((a, b) => discountPercent(b.mrp, b.price) - discountPercent(a.mrp, a.price))
    .slice(0, 10);
  const shopEverything = products.slice(0, 10);

  const whyUs = [
    { icon: Sparkles, title: 'Freshly prepared favourites', desc: 'Cakes, pastries and savoury favourites for every occasion.' },
    { icon: Truck, title: 'Local Delivery', desc: 'Delivery is available within the store service area.' },
    { icon: Banknote, title: 'Cash on Delivery', desc: 'Pay in cash when your order arrives.' },
    { icon: Package, title: 'Order Status Updates', desc: 'Check the latest saved progress from your Orders page.' },
    { icon: Headphones, title: 'Customer Support', desc: 'Easy access to contact and support information.' },
    { icon: Award, title: 'Made for celebrations', desc: 'Personalise your celebration with a custom cake enquiry.' },
  ];

  const phone = settings?.phone ?? '+91 82521 98090';
  const address = settings?.address ?? 'Near Prajapati Market, Jainamore, Bokaro, Jharkhand 829301';
  const hours = settings?.opening_hours ?? 'Contact store for hours';
  const trustStatement = settings?.trust_statement ?? '100% VEGETARIAN';
  const radius = Number(settings?.delivery_radius_km ?? 3);
  const deliveryFee = Number(devSettings.delivery_fee ?? 0);
  const freeDeliveryThreshold = Number(devSettings.free_delivery_threshold ?? 199);
  const minimumOrderValue = Number(devSettings.min_order_value ?? 0);
  const codEnabled = devSettings.cod_enabled !== 'false';

  const heroSection = sections.find((s) => s.id === 'hero');
  const legacyHeroTitle = 'Your Daily Needs. Delivered Fast.';
  const legacyHeroSubtitle = 'Groceries, fruits, vegetables and everyday essentials delivered to your doorstep.';
  const heroTitle = [legacyHeroTitle, 'Your neighborhood shop, at your fingertips'].includes(heroSection?.title || '')
    ? 'Good food. Great moods.'
    : heroSection?.title || 'Good food. Great moods.';
  const heroSubtitle = [legacyHeroSubtitle, 'Fresh essentials. Local delivery.'].includes(heroSection?.subtitle || '')
    ? 'A slice of happiness.'
    : heroSection?.subtitle || 'A slice of happiness.';
  const heroDescription = heroSection?.description
    || 'From celebration cakes to cheesy pizzas and crispy burgers. Find your favourites and order from Cake n Gifts.';
  const activeHeroImageUrl = heroSection?.image_url || heroImageUrl || '/cng/hero-food.webp';
  const showCategories = sections.find((s) => s.id === 'categories')?.is_enabled ?? true;
  const showBestsellers = sections.find((s) => s.id === 'bestsellers')?.is_enabled ?? true;
  const showDeals = sections.find((s) => s.id === 'deals')?.is_enabled ?? true;
  const showOffers = sections.find((s) => s.id === 'offers')?.is_enabled ?? true;
  const showShopAll = sections.find((s) => s.id === 'shop_all')?.is_enabled ?? true;
  const showWhyUs = sections.find((s) => s.id === 'why_us')?.is_enabled ?? true;
  const showExperience = sections.find((s) => s.id === 'experience')?.is_enabled ?? true;
  const showReviews = sections.find((s) => s.id === 'reviews')?.is_enabled ?? true;
  const showContact = sections.find((s) => s.id === 'contact')?.is_enabled ?? true;
  const showCollections = sections.find((s) => s.id === 'featured_collections')?.is_enabled ?? true;
  const showDeliveryGuide = sections.find((s) => s.id === 'delivery_guide')?.is_enabled ?? true;
  const sectionOrder = (id: string, fallback: number) => sections.find((section) => section.id === id)?.sort_order ?? fallback;
  const sectionCopy = (id: string, key: 'title' | 'subtitle' | 'description', fallback: string) => sections.find((section) => section.id === id)?.[key] || fallback;
  const customSections = sections.filter((section) => !['hero','categories','featured_collections','bestsellers','deals','offers','shop_all','delivery_guide','why_us','experience','reviews','contact'].includes(section.id) && section.is_enabled);

  if (publishedBuilderDoc && !isStudioPreview) {
    const theme = (publishedBuilderDoc.theme || {}) as Record<string, string | number>;
    const elements = Array.isArray(publishedBuilderDoc.elements) ? publishedBuilderDoc.elements as Array<Record<string, unknown>> : [];
    return <div className="min-h-screen" style={{ background: String(theme.background || '#fbfaf7'), color: String(theme.text || '#243128'), fontFamily: String(theme.font || 'Inter') }}>
      <style>{`@keyframes dsPubFade{from{opacity:0}to{opacity:1}}@keyframes dsPubUp{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:translateY(0)}}@keyframes dsPubZoom{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}[data-builder-trigger=hover]:hover{animation:var(--builder-hover-animation)!important}@media(prefers-reduced-motion:reduce){.ds-pub-motion{animation:none!important;transition:none!important}}`}</style>
      {elements.map((element) => {
        const style = (element.style || {}) as Record<string, string | number>;
        const animation = (element.animation || {}) as Record<string, unknown>;
        const motionName = animation.preset === 'fade-up' ? 'dsPubUp' : animation.preset === 'zoom' ? 'dsPubZoom' : animation.preset === 'none' || !animation.preset ? 'none' : 'dsPubFade';
        const content = (element.content || {}) as Record<string, unknown>;
        const slides = Array.isArray(content.slides) ? content.slides as Array<Record<string, unknown>> : [];
        const activeSlide = slides[(builderSlide[String(element.id)] || 0) % Math.max(1, slides.length)] || {};
        const commonStyle: CSSProperties = { width: `${Math.min(100, Math.max(10, Number(element.width || 100)))}%`, margin: '12px auto', minHeight: Number(element.height || 16) * 2, padding: element.type === 'announcement' ? '12px 18px' : '18px', background: element.type === 'image' ? 'transparent' : String(style.background || 'transparent'), color: String(style.color || theme.text || '#243128'), borderRadius: `${Number(style.radius ?? theme.radius ?? 12)}px`, fontSize: `${Number(style.fontSize || 16)}px`, textAlign: (style.textAlign || 'left') as CSSProperties['textAlign'], animation: motionName === 'none' || (['hover','click'].includes(String(animation.trigger)) && builderPlay !== String(element.id)) ? 'none' : `${motionName} ${Math.min(5000, Math.max(100, Number(animation.duration || 700)))}ms ease ${Math.max(0, Number(animation.delay || 0))}ms both`, animationPlayState: animation.trigger === 'scroll' ? 'paused' : 'running' };
        const interactionProps = { onMouseEnter: () => { if (animation.trigger === 'hover') setBuilderPlay(String(element.id)); }, onClick: () => { if (animation.trigger === 'click') setBuilderPlay(String(element.id)); }, onAnimationEnd: () => { if (builderPlay === String(element.id)) setBuilderPlay(null); } };
        if (element.type === 'image') return <div key={String(element.id)} data-builder-scroll={animation.trigger === 'scroll' ? 'true' : undefined} {...interactionProps} style={commonStyle}><img src={String(content.src || '')} alt={String(content.alt || '')} className="max-h-[560px] w-full rounded-2xl object-cover"/></div>;
        if (element.type === 'ad_slider') return <section key={String(element.id)} data-builder-scroll={animation.trigger === 'scroll' ? 'true' : undefined} {...interactionProps} style={{ ...commonStyle, width: 'min(94%, 1200px)', minHeight: 220, display: 'grid', placeItems: 'center', textAlign: 'center', background: String(activeSlide.background || '#e8eee8') }}><div><p className="text-2xl font-black sm:text-4xl">{String(activeSlide.title || element.text || 'Promotion')}</p><p className="mt-3 text-sm opacity-75">{String(activeSlide.subtitle || '')}</p><div className="mt-4 flex justify-center gap-2">{slides.map((_, index) => <button key={index} aria-label={`Show promotion ${index + 1}`} onClick={() => setBuilderSlide((current) => ({ ...current, [String(element.id)]: index }))} className={`h-2 w-2 rounded-full ${index === (builderSlide[String(element.id)] || 0) ? 'bg-current' : 'bg-current/30'}`} />)}</div></div></section>;
        if (element.type === 'product_strip') return <section key={String(element.id)} data-builder-scroll={animation.trigger === 'scroll' ? 'true' : undefined} {...interactionProps} style={{ ...commonStyle, width: 'min(94%, 1200px)' }}><h2 className="mb-4 text-2xl font-bold">{String(element.text || 'Popular picks')}</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{products.slice(0, 4).map((product) => <ProductCard key={product.id} product={product}/>)}</div></section>;
        if (element.type === 'button') return <div key={String(element.id)} data-builder-scroll={animation.trigger === 'scroll' ? 'true' : undefined} {...interactionProps} style={{ ...commonStyle, display: 'flex', justifyContent: style.textAlign === 'center' ? 'center' : 'flex-start' }}><Link to="/products" className="inline-flex rounded-xl px-6 py-3 font-bold" style={{ background: String(style.background || theme.accent || '#263b2d'), color: String(style.color || '#fff') }}>{String(element.text || 'Shop now')}</Link></div>;
        if (element.type === 'shape') return <div key={String(element.id)} style={{ ...commonStyle, height: 64 }} />;
        return <div key={String(element.id)} data-builder-scroll={animation.trigger === 'scroll' ? 'true' : undefined} {...interactionProps} style={commonStyle}>{element.type === 'heading' ? <h1 className="text-3xl font-black leading-tight sm:text-5xl">{String(element.text || '')}</h1> : <p>{String(element.text || '')}</p>}</div>;
      })}
    </div>;
  }

  return (
    <div className="cng-store-home min-h-screen app-bg flex flex-col" onClick={handleStudioPreviewClick}>
      <style>{`@keyframes tdsFade{from{opacity:0}to{opacity:1}}@keyframes tdsFadeUp{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:translateY(0)}}@keyframes tdsFadeDown{from{opacity:0;transform:translateY(-24px)}to{opacity:1;transform:translateY(0)}}@keyframes tdsSlideLeft{from{opacity:0;transform:translateX(34px)}to{opacity:1;transform:translateX(0)}}@keyframes tdsSlideRight{from{opacity:0;transform:translateX(-34px)}to{opacity:1;transform:translateX(0)}}@keyframes tdsZoom{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}@keyframes tdsPop{0%{opacity:0;transform:scale(.86)}70%{transform:scale(1.025)}100%{opacity:1;transform:scale(1)}}@keyframes tdsBlur{from{opacity:0;filter:blur(12px)}to{opacity:1;filter:blur(0)}}@keyframes tdsReveal{from{opacity:0;clip-path:inset(0 0 100% 0)}to{opacity:1;clip-path:inset(0 0 0 0)}}[data-cms-motion-trigger="scroll"]:not([data-motion-visible="true"]){animation-play-state:paused!important}[data-cms-section]{transition:outline-color .16s ease}${isStudioPreview ? '[data-cms-section]{cursor:pointer}[data-cms-section][data-studio-selected="true"]{outline:2px solid #42945a;outline-offset:-2px}[data-cms-section]:hover{outline:1px dashed #80ad87;outline-offset:-2px}' : ''}@media(prefers-reduced-motion:reduce){[data-cms-section]{animation:none!important;transition:none!important;scroll-behavior:auto!important}}`}</style>
      {/* Reference-led hero; legacy studio draft remains editable */}
      {!isStudioPreview && (heroSection?.is_enabled ?? true) && (
        <section style={{ order: sectionOrder('hero', 1), ...motionStyleFor('hero') }} data-cms-section="hero" data-cms-motion-trigger={motionConfigFor('hero').trigger}>
          <EditorialFoodHero title={heroTitle} subtitle={heroSubtitle} description={heroDescription} image={activeHeroImageUrl} ctaLabel={heroSection?.cta_label || 'Explore menu'} ctaUrl={heroSection?.cta_url || '/products'} categories={categories} offers={offers}/>
        </section>
      )}
      {/* HERO — visual CMS draft preview */}
      {isStudioPreview && (heroSection?.is_enabled ?? true) && (
        <section style={{ order: sectionOrder('hero', 1), ...motionStyleFor('hero') }} data-cms-section="hero" data-cms-motion-trigger={motionConfigFor('hero').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'hero' ? 'true' : 'false'} className="relative overflow-hidden bg-[#ffffff] px-4 py-5 sm:py-8">
          <div className="relative mx-auto max-w-7xl">
            <div className="relative overflow-hidden rounded-[2rem] cng-hero cng-hero-v2 bg-[#fff0df] ring-1 ring-[#f6d9bf]">
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-orange-200/30 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-green-200/40 blur-3xl" />
              <div className="relative grid items-center gap-8 p-6 sm:p-10 lg:grid-cols-[1.05fr_0.95fr] lg:px-12 lg:py-7">
                <motion.div
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5 }}
                  className="relative z-10"
                >
                  <div className="cng-veg-tag"><span aria-hidden="true"/> 100% VEGETARIAN</div>
                  <h1 data-cms-field="title" className="mt-5 max-w-2xl text-4xl font-extrabold leading-[1.08] tracking-tight text-slate-950 sm:text-5xl lg:text-[3.1rem]">
                    {heroTitle}
                    <span data-cms-field="subtitle" className="mt-2 block text-[#c4510b]">
                      {heroSubtitle}
                    </span>
                  </h1>
                  <p data-cms-field="description" className="mt-5 max-w-xl text-sm leading-7 text-slate-600 sm:text-base">
                    {heroDescription}
                  </p>
                  <div className="mt-7 flex flex-wrap gap-3">
                    <Link
                      to={heroSection?.cta_url || '/products'}
                      data-cms-field="cta_label"
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#c4510b] px-5 py-3 text-sm font-extrabold text-white shadow-md shadow-green-900/10 transition hover:-translate-y-0.5 hover:bg-[#a63e08]"
                    >
                      {heroSection?.cta_label || 'Explore menu'} <ArrowRight className="h-4 w-4" />
                    </Link>
                    <Link
                      to="/custom-cake"
                      className="inline-flex items-center justify-center rounded-xl border border-[#f1d3be] bg-white/85 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-white"
                    >
                      Customise a cake
                    </Link>
                  </div>
                  <div className="mt-8 grid max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {[
                      { icon: MapPin, label: 'Service area', value: settings?.store_lat != null && settings?.store_lng != null ? `Within ${radius} km` : 'Confirm with store' },
                      { icon: Clock, label: 'Store hours', value: hours },
                      { icon: Banknote, label: 'Payment', value: codEnabled ? 'Cash on Delivery' : 'See checkout' },
                    ].map((item) => (
                      <div key={item.label} className="flex items-center gap-2.5 rounded-xl border border-white/80 bg-white/75 px-3 py-2.5">
                        <item.icon className="h-4 w-4 shrink-0 text-orange-600" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{item.label}</p>
                          <p className="truncate text-xs font-bold text-slate-800">{item.value}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.45, delay: 0.12 }}
                  className="relative mx-auto w-full max-w-xl cng-hero-visual"
                >
                  <div className="relative overflow-hidden rounded-[1.7rem] bg-white p-2 shadow-xl shadow-orange-900/10">
                    {activeHeroImageUrl ? (
                      <img
                        data-cms-field="image"
                        src={activeHeroImageUrl}
                        alt={String(heroSection?.config?.alt_text || heroTitle)}
                        className="h-64 w-full rounded-[1.2rem] object-cover sm:h-80 lg:h-[19rem]"
                      />
                    ) : (
                      <div className="grid h-64 place-items-center rounded-[1.2rem] bg-orange-50 text-sm text-slate-500 sm:h-80 lg:h-[19rem]">
                        Add a hero image in the media manager
                      </div>
                    )}
                    <div className="absolute inset-x-2 bottom-2 rounded-b-[1.2rem] bg-gradient-to-t from-black/65 via-black/20 to-transparent px-5 pb-5 pt-14">
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-orange-200">Cake n Gifts · Jainamore</p>
                      <p className="mt-1 text-sm font-semibold text-white">Cakes, pizzas, burgers & more · 100% veg</p>
                    </div>
                  </div>
                  <motion.div
                    animate={{ y: [0, -5, 0] }}
                    transition={{ duration: 3.5, repeat: 2 }}
                    className="absolute -left-3 top-8 hidden rounded-2xl border border-white/60 bg-white px-4 py-3 text-slate-900 shadow-xl sm:block lg:-left-7"
                  >
                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 place-items-center rounded-xl bg-orange-50 text-orange-700"><ShoppingBag className="h-5 w-5" /></div>
                      <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Simple checkout</p><p className="text-xs font-extrabold">Review before ordering</p></div>
                    </div>
                  </motion.div>
                  <div className="absolute -bottom-4 right-3 rounded-2xl border border-white/60 bg-white px-4 py-3 text-slate-900 shadow-xl sm:right-6">
                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 place-items-center rounded-xl bg-green-50 text-green-700"><Truck className="h-5 w-5" /></div>
                      <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Local delivery</p><p className="text-xs font-extrabold">Service-area checked</p></div>
                    </div>
                  </div>
                </motion.div>
              </div>
            </div>
          </div>
        </section>
      )}

      {!isStudioPreview && showCategories && <EditorialMenu products={products} categories={categories} order={sectionOrder('categories', 2) + 0.2} loading={catalogLoading}/>}
      {/* Food discovery, following the original hero and before product grids */}
      {showCategories && <FoodDiscovery order={sectionOrder('categories', 2) + 0.1} categories={categories} />}
      {/* CATEGORIES */}
      {showCategories && (
        <section style={{ order: sectionOrder('categories', 2), ...motionStyleFor('categories') }} data-cms-section="categories" data-cms-motion-trigger={motionConfigFor('categories').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'categories' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-8">
          {catalogError && (
            <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Catalog temporarily unavailable: {catalogError}</span>
            </div>
          )}
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-600">Find your favourites</p>
              <h2 data-cms-field="title" className="mt-1 text-xl font-extrabold text-slate-950 sm:text-2xl">{sectionCopy('categories', 'title', 'What’s on your mind?')}</h2>
            </div>
            <Link to="/products" className="text-sm font-bold text-green-700 hover:text-green-800">
              Explore menu <ArrowRight className="ml-1 inline h-4 w-4" />
            </Link>
          </div>
          {loading ? (
            <div className="flex gap-3 overflow-hidden">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="w-24 shrink-0 animate-pulse">
                  <div className="mx-auto h-20 w-20 rounded-full bg-gray-100" />
                  <div className="mx-auto mt-2 h-3 w-16 rounded bg-gray-100" />
                </div>
              ))}
            </div>
          ) : categories.length > 0 ? (
            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:gap-5">
              {categories.map((cat, i) => {
                const CategoryIcon = getCategoryIcon(cat.name);
                return (
                  <motion.div
                    key={cat.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                    whileHover={{ y: -4 }}
                    whileTap={{ scale: 0.97 }}
                    className="w-24 shrink-0 snap-start sm:w-32"
                  >
                    <Link
                      to={`/category/${cat.slug}`}
                      className="group flex flex-col gap-2 text-center"
                    >
                      <div className={`relative grid mx-auto h-20 w-20 place-items-center overflow-hidden rounded-full ${['bg-[#fff0e5]', 'bg-[#fce9eb]', 'bg-[#fff2e4]', 'bg-[#fff4df]'][i % 4]} ring-1 ring-black/[0.03] shadow-sm transition group-hover:shadow-md sm:h-28 sm:w-28`}>
                        {(cat.image || foodImage(cat.name)) ? (
                          <img
                            src={cat.image || foodImage(cat.name)}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover transition group-hover:scale-110"
                          />
                        ) : (
                          <div aria-hidden="true" className="flex h-full w-full items-center justify-center">
                            <CategoryIcon className="h-9 w-9 text-brand-green" strokeWidth={1.6} />
                          </div>
                        )}
                      </div>
                      <span className="line-clamp-2 text-xs font-bold leading-tight text-slate-700 group-hover:text-green-700">
                        {cat.name}
                      </span>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-gray-400 text-center py-8">Categories will appear here once added by the store.</p>
          )}
        </section>
      )}

      {/* CURATED PRODUCT COLLECTIONS */}
      {showCollections && collections.length > 0 && (
        <section style={{ order: sectionOrder('featured_collections', 3), ...motionStyleFor('featured_collections') }} data-cms-section="featured_collections" data-cms-motion-trigger={motionConfigFor('featured_collections').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'featured_collections' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-7" aria-labelledby="featured-collections-title">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-600">Made for easier shopping</p><h2 data-cms-field="title" id="featured-collections-title" className="mt-1 text-xl font-extrabold text-slate-950 sm:text-2xl">{sectionCopy('featured_collections', 'title', 'Explore collections')}</h2></div>
            <Link to="/products" className="text-sm font-bold text-green-700 hover:text-green-800">Shop all <ArrowRight className="ml-1 inline h-4 w-4" /></Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {collections.slice(0, 8).map((collection) => (
              <Link key={collection.id} to={`/collections/${collection.slug}`} className="group relative min-h-36 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                {collection.image_url && <img src={collection.image_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105" />}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/15 to-transparent" />
                <div className="relative flex min-h-36 flex-col justify-end p-4 text-white"><span className="text-sm font-extrabold">{collection.title}</span>{collection.description && <span className="mt-1 line-clamp-2 text-xs text-white/85">{collection.description}</span>}<span className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold">Explore <ArrowRight className="h-3 w-3" /></span></div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* BEST SELLERS */}
      {showBestsellers && bestSellers.length > 0 && (
        <section style={{ order: sectionOrder('bestsellers', 4), ...motionStyleFor('bestsellers') }} data-cms-section="bestsellers" data-cms-motion-trigger={motionConfigFor('bestsellers').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'bestsellers' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-6">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-600">Picked around here</p>
              <h2 data-cms-field="title" className="mt-1 text-xl font-extrabold text-slate-950 sm:text-2xl">{sectionCopy('bestsellers', 'title', 'Best Sellers')}</h2>
            </div>
            <Link to="/products?sort=bestseller" className="text-sm font-bold text-green-700 hover:text-green-800">
              See all <ArrowRight className="ml-1 inline h-4 w-4" />
            </Link>
          </div>
          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 pb-4">
            <div className="flex snap-x snap-mandatory gap-3 sm:gap-4">
              {bestSellers.map((p) => (
                <div key={p.id} className="w-[calc(50%-0.375rem)] shrink-0 snap-start sm:w-[calc(33.333%-0.5rem)] md:w-[calc(25%-0.5625rem)] lg:w-[220px]">
                  <ProductCard product={p} />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TODAY'S DEALS — discounted products */}
      {showDeals && dealProducts.length > 0 && (
        <section style={{ order: sectionOrder('deals', 5), ...motionStyleFor('deals') }} data-cms-section="deals" data-cms-motion-trigger={motionConfigFor('deals').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'deals' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-10">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-600">A little more for less</p>
              <h2 data-cms-field="title" className="mt-1 text-xl font-extrabold text-slate-950 sm:text-2xl">{sectionCopy('deals', 'title', "Today's Deals")}</h2>
            </div>
            <Link to="/offers" className="text-sm font-bold text-green-700 hover:text-green-800">
              All offers <ArrowRight className="ml-1 inline h-4 w-4" />
            </Link>
          </div>
          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 pb-4">
            <div className="flex snap-x snap-mandatory gap-3 sm:gap-4">
              {dealProducts.map((p) => (
                <div key={p.id} className="w-[calc(50%-0.375rem)] shrink-0 snap-start sm:w-[calc(33.333%-0.5rem)] md:w-[calc(25%-0.5625rem)] lg:w-[220px]">
                  <ProductCard product={p} />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* OFFERS BANNERS */}
      {showOffers && offers.length > 0 && (
        <section style={{ order: sectionOrder('offers', 6), ...motionStyleFor('offers') }} data-cms-section="offers" data-cms-motion-trigger={motionConfigFor('offers').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'offers' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-6">
          <h2 data-cms-field="title" className="mb-6 text-2xl font-bold text-gray-900">{sectionCopy('offers', 'title', 'Special Offers')}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {offers.map((offer, i) => (
              <motion.div
                key={offer.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: i * 0.1 }}
                className="relative overflow-hidden rounded-2xl bg-[#fff1e2] p-5 text-slate-900 shadow-sm ring-1 ring-orange-100"
              >
                <div className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-orange-200/50" />
                <div className="absolute -bottom-8 -right-8 h-32 w-32 rounded-full bg-yellow-200/50" />
                <span className="relative inline-block rounded-full bg-white px-3 py-1 text-xs font-bold text-orange-700">
                  {offer.badge}
                </span>
                <h3 className="relative mt-3 text-xl font-extrabold">{offer.title}</h3>
                <p className="relative mt-1 text-sm text-slate-600">{offer.description}</p>
                <div className="relative mt-3 text-2xl font-black text-[#df682b]">{offer.discount}</div>
                <Link
                  to="/offers"
                  className="relative mt-3 inline-block rounded-lg bg-white px-4 py-2 text-xs font-bold text-slate-800 shadow-sm transition hover:bg-orange-50"
                >
                  Grab Deal
                </Link>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* SHOP EVERYTHING */}
      {showShopAll && shopEverything.length > 0 && (
        <section style={{ order: sectionOrder('shop_all', 7), ...motionStyleFor('shop_all') }} data-cms-section="shop_all" data-cms-motion-trigger={motionConfigFor('shop_all').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'shop_all' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-10">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-600">Find your next favourite</p>
              <h2 data-cms-field="title" className="mt-1 text-xl font-extrabold text-slate-950 sm:text-2xl">{sectionCopy('shop_all', 'title', 'Explore the full menu')}</h2>
            </div>
            <Link to="/products" className="text-sm font-bold text-green-700 hover:text-green-800">
              Browse all <ArrowRight className="ml-1 inline h-4 w-4" />
            </Link>
          </div>
          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 pb-4">
            <div className="flex snap-x snap-mandatory gap-3 sm:gap-4">
              {shopEverything.map((p) => (
                <div key={p.id} className="w-[calc(50%-0.375rem)] shrink-0 snap-start sm:w-[calc(33.333%-0.5rem)] md:w-[calc(25%-0.5625rem)] lg:w-[220px]">
                  <ProductCard product={p} />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {showDeliveryGuide && (
      <section style={{ order: sectionOrder('delivery_guide', 8), ...motionStyleFor('delivery_guide') }} data-cms-section="delivery_guide" data-cms-motion-trigger={motionConfigFor('delivery_guide').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'delivery_guide' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-10">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-green-50 via-white to-orange-50 p-6 ring-1 ring-green-100 md:p-8">
          <div className="grid gap-8 lg:grid-cols-[1.3fr_0.7fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-green-700 ring-1 ring-green-100">
                <Truck className="h-3.5 w-3.5" /> Local home delivery
              </span>
              <h2 data-cms-field="title" className="mt-4 text-2xl font-bold text-gray-900">{sectionCopy('delivery_guide', 'title', 'Ordering made simple')}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-600">
                {sectionCopy('delivery_guide', 'description', 'Browse the live catalog, check each item’s unit and listed price, then add your delivery address. Checkout checks the pinned location against the configured delivery area and shows the payable total before you place the order.')}
              </p>
              <ol className="mt-6 grid gap-3 sm:grid-cols-2">
                {[
                  { icon: ShoppingBag, title: 'Choose your items', text: 'Build your basket from the products currently listed by the store.' },
                  { icon: MapPin, title: 'Check the address', text: 'Use a saved address or provide the map location at checkout.' },
                  { icon: Banknote, title: 'Review and pay', text: codEnabled ? 'See delivery fees and accepted coupons before confirming. Pay cash when the order arrives.' : 'Review checkout for current payment and ordering availability.' },
                  { icon: Package, title: 'Follow order progress', text: 'Check the order status in your account and contact the shop if you need help.' },
                ].map((step) => (
                  <li key={step.title} className="flex gap-3 rounded-2xl bg-white/80 p-4">
                    <step.icon className="mt-0.5 h-5 w-5 shrink-0 text-green-700" />
                    <div>
                      <h3 className="text-sm font-semibold text-gray-900">{step.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-gray-600">{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              <Link to="/custom-cake" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-green-700 hover:text-green-800">
                Read delivery details <span aria-hidden="true">→</span>
              </Link>
            </div>
            <div className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-900"><MapPin className="h-4 w-4 text-green-600" /> Service area</div>
                <p className="mt-1 text-sm text-gray-600">About {Number.isFinite(radius) ? radius : 3} km from the store. Checkout verifies the pinned location.</p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Clock className="h-4 w-4 text-green-600" /> Store hours</div>
                <p className="mt-1 text-sm text-gray-600">{hours}</p>
              </div>
              <div className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-center gap-2 text-sm font-semibold text-gray-900"><Banknote className="h-4 w-4 text-green-600" /> Delivery and payment</div>
                <p className="mt-1 text-sm text-gray-600">
                  {freeDeliveryThreshold > 0
                    ? `Free delivery from ${formatPrice(freeDeliveryThreshold)}; otherwise ${formatPrice(deliveryFee)}.`
                    : 'Current settings waive delivery fees for all item subtotals.'}
                  {minimumOrderValue > 0 ? ` Minimum order: ${formatPrice(minimumOrderValue)}.` : ''}
                  {codEnabled ? ' Cash on Delivery.' : ' Cash on Delivery is currently disabled.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
      )}

      {/* WHY CHOOSE CAKE N GIFTS */}
      {showWhyUs && (
        <section style={{ order: sectionOrder('why_us', 9), ...motionStyleFor('why_us') }} data-cms-section="why_us" data-cms-motion-trigger={motionConfigFor('why_us').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'why_us' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-10">
          <div className="text-center mb-8">
            <h2 data-cms-field="title" className="text-2xl font-bold text-gray-900">{sectionCopy('why_us', 'title', 'Why Choose Cake n Gifts?')}</h2>
            <p data-cms-field="subtitle" className="mt-1 text-sm text-gray-500">{sectionCopy('why_us', 'subtitle', 'Your local bakery & food shop')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {whyUs.map((w, i) => (
              <motion.div
                key={w.title}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05 }}
                className="flex items-start gap-4 rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm hover:shadow-md transition"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-green-50">
                  <w.icon className="h-6 w-6 text-green-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900">{w.title}</h3>
                  <p className="mt-0.5 text-sm text-gray-500">{w.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* 10+ YEARS EXPERIENCE */}
      {showExperience && (
        <section style={{ order: sectionOrder('experience', 10), ...motionStyleFor('experience') }} data-cms-section="experience" data-cms-motion-trigger={motionConfigFor('experience').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'experience' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-10">
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            className="relative overflow-hidden rounded-3xl bg-gray-900 p-8 md:p-12"
          >
            <div className="absolute -top-12 -right-12 h-48 w-48 rounded-full bg-green-500/10 blur-2xl" />
            <div className="absolute -bottom-12 -left-12 h-48 w-48 rounded-full bg-green-500/10 blur-2xl" />
            <div className="relative grid items-center gap-6 md:grid-cols-1">
              <div>
                <span data-cms-field="title" className="text-5xl md:text-6xl font-extrabold text-white">{sectionCopy('experience', 'title', trustStatement)}</span>
                <span className="block mt-1 text-lg font-semibold text-green-400">
                  {trustStatement.split(' ').slice(1).join(' ')}
                </span>
                <p className="mt-4 text-sm leading-relaxed text-gray-400 max-w-md">
                  Serving the local community with quality, freshness, and personal service, now with the
                  convenience of online ordering.
                </p>
                <div className="mt-6 flex flex-wrap gap-4">
                  {[
                    { icon: CheckCircle2, label: 'Trusted by Local Customers' },
                    { icon: Sparkles, label: 'Quality Products' },
                    { icon: Truck, label: 'Reliable Delivery' },
                    { icon: Heart, label: 'Customer First' },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center gap-2 text-sm text-gray-300">
                      <item.icon className="h-4 w-4 text-green-400" />
                      {item.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </section>
      )}

      {/* REVIEWS */}
      {showReviews && reviews.length > 0 && (
        <section style={{ order: sectionOrder('reviews', 11), ...motionStyleFor('reviews') }} data-cms-section="reviews" data-cms-motion-trigger={motionConfigFor('reviews').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'reviews' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-10">
          <div className="text-center mb-8">
            <h2 data-cms-field="title" className="text-2xl font-bold text-gray-900">{sectionCopy('reviews', 'title', 'What Our Customers Say')}</h2>
            <p data-cms-field="subtitle" className="mt-1 text-sm text-gray-500">{sectionCopy('reviews', 'subtitle', 'Real reviews from our local community')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {reviews.map((r, i) => (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05 }}
                className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100 font-bold text-green-700">
                    {r.customer_name.charAt(0)}
                  </div>
                  <div>
                    <div className="font-semibold text-gray-900 text-sm">{r.customer_name}</div>
                    <div className="flex">
                      {Array.from({ length: 5 }).map((_, j) => (
                        <Star
                          key={j}
                          className={`h-3.5 w-3.5 ${
                            j < r.rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-sm text-gray-600">{r.comment}</p>
              </motion.div>
            ))}
          </div>
        </section>
      )}

      {/* STORE INFO / CONTACT */}
      {showContact && (
        <section style={{ order: sectionOrder('contact', 12), ...motionStyleFor('contact') }} data-cms-section="contact" data-cms-motion-trigger={motionConfigFor('contact').trigger} data-studio-selected={isStudioPreview && previewSelectedId === 'contact' ? 'true' : 'false'} className="mx-auto w-full max-w-7xl px-4 py-10">
          <div className="overflow-hidden rounded-3xl bg-white ring-1 ring-gray-100 shadow-sm">
            <div className="grid md:grid-cols-2">
              <div className="p-6 md:p-8">
                <div className="inline-flex items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700 mb-4">
                  <MapPin className="h-3.5 w-3.5" /> Visit Our Store
                </div>
                <h2 data-cms-field="title" className="text-2xl font-bold text-gray-900">{sectionCopy('contact', 'title', 'Cake n Gifts')}</h2>
                <p className="text-sm text-gray-500">Grocery Store · {address}</p>
                <div className="mt-4 space-y-3 text-sm text-gray-600">
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 mt-0.5 text-green-600 shrink-0" />
                    <span>{address}</span>
                  </div>
                  <a href={`tel:${phone.replace(/\s/g, '')}`} className="flex items-center gap-2 hover:text-green-700">
                    <Phone className="h-4 w-4 text-green-600" /> {phone}
                  </a>
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-green-600" /> Open: {hours}
                  </div>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href={`tel:${phone.replace(/\s/g, '')}`}
                    className="flex items-center gap-2 rounded-xl bg-brand-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-800"
                  >
                    <Phone className="h-4 w-4" /> Call Store
                  </a>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 rounded-xl border-2 border-green-600 px-5 py-2.5 text-sm font-semibold text-green-700 hover:bg-green-50"
                  >
                    <Navigation className="h-4 w-4" /> Get Directions
                  </a>
                  <Link
                    to="/contact"
                    className="flex items-center gap-2 rounded-xl border-2 border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Contact Us
                  </Link>
                </div>
              </div>
              <div className="relative min-h-[250px] bg-gradient-to-br from-green-100 to-green-50">
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="text-center">
                    <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-white shadow-lg">
                      <MapPin className="h-10 w-10 text-green-600" />
                    </div>
                    <p className="mt-3 text-sm font-medium text-gray-600">{address}</p>
                    <p className="text-xs text-gray-400">{settings?.store_lat != null && settings?.store_lng != null ? `Serving within ${settings.delivery_radius_km} km` : 'Delivery area to be confirmed'}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {customSections.map((section) => {
        const theme = String(section.config?.theme || 'soft');
        const themeClass = theme === 'forest' ? 'bg-[#e5efe5]' : theme === 'sand' ? 'bg-[#f8efe1]' : theme === 'night' ? 'bg-[#1c2d24] text-white' : 'bg-white';
        const align = section.config?.align === 'center' ? 'text-center items-center' : 'text-left items-start';
        return (
          <section key={section.id} data-cms-section={section.id} data-studio-selected={isStudioPreview && previewSelectedId === section.id ? 'true' : 'false'} data-cms-motion-trigger={motionConfigFor(section.id).trigger} style={{ order: section.sort_order, ...motionStyleFor(section.id) }} className="mx-auto w-full max-w-7xl px-4 py-7">
            <div className={`flex flex-col gap-3 overflow-hidden rounded-3xl p-6 ring-1 ring-black/5 sm:p-9 ${themeClass} ${align}`}>
              {section.image_url && <img data-cms-field="image" src={section.image_url} alt={String(section.config?.alt_text || '')} loading="lazy" className="max-h-64 w-full rounded-2xl object-cover" />}
              <p className={`text-[10px] font-bold uppercase tracking-[.16em] ${theme === 'night' ? 'text-green-200' : 'text-green-700'}`}>{section.name}</p>
              <h2 data-cms-field="title" className="text-2xl font-extrabold">{section.title}</h2>
              {section.subtitle && <p className={`text-sm font-semibold ${theme === 'night' ? 'text-white/75' : 'text-slate-600'}`}>{section.subtitle}</p>}
              {section.description && <p data-cms-field="description" className={`max-w-3xl whitespace-pre-line text-sm leading-7 ${theme === 'night' ? 'text-white/75' : 'text-slate-600'}`}>{section.description}</p>}
              {section.cta_label && section.cta_url && <Link to={section.cta_url} className="inline-flex items-center gap-2 rounded-xl bg-[#c4510b] px-4 py-2.5 text-xs font-bold text-white">{section.cta_label}<ArrowRight className="h-4 w-4" /></Link>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
