import { Link } from 'react-router-dom';
import { MapPin, Phone, Clock, ShoppingBag, Truck, Banknote, Heart } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useStoreSettings } from '@/lib/useStoreConfig';
import { CAKE_BUSINESS, safePartnerLink } from '@/lib/cakeBusiness';

export default function Footer() {
  const {settings} = useStoreSettings();
  const phone = settings?.phone || CAKE_BUSINESS.phone;
  const partners = [[ 'Swiggy', safePartnerLink(settings?.swiggy_url ?? CAKE_BUSINESS.swiggy,['swiggy.com']) ],['Zomato',safePartnerLink(settings?.zomato_url ?? CAKE_BUSINESS.zomato,['zomato.com'])],['Instagram',safePartnerLink(settings?.instagram_url ?? CAKE_BUSINESS.instagram,['instagram.com'])],['Facebook',safePartnerLink(settings?.facebook_url,['facebook.com'])]];
  const cols = [
    {
      title: 'Cake n Gifts',
      links: [
        { label: 'About Us', to: '/about' },
        { label: 'Contact', to: '/contact' },
        { label: 'Store Location', to: '/contact' },
      ],
    },
    {
      title: 'Shop',
      links: [
        { label: 'Full menu', to: '/products' },
        { label: 'Custom cakes', to: '/custom-cake' },
        { label: 'Categories', to: '/products' },
        { label: 'Best Sellers', to: '/products?sort=bestseller' },
        { label: 'Offers', to: '/offers' },
      ],
    },
    {
      title: 'Customer Support',
      links: [
        { label: 'Help Center', to: '/help' },
        { label: 'Contact Us', to: '/contact' },
        { label: 'Order Tracking', to: '/orders' },
        { label: 'Refund Policy', to: '/refund-policy' },
        { label: 'Delivery Policy', to: '/delivery-policy' },
      ],
    },
    {
      title: 'Legal',
      links: [
        { label: 'Privacy Policy', to: '/privacy' },
        { label: 'Terms & Conditions', to: '/terms' },
        { label: 'Refund Policy', to: '/refund-policy' },
        { label: 'Delivery Policy', to: '/delivery-policy' },
      ],
    },
  ];

  return (
    <footer className="mt-16 footer-surface py-12">
      <div className="mx-auto max-w-7xl px-4 py-12">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-3 lg:grid-cols-6">
          <div className="col-span-2">
            <BrandLogo
              variant="wordmark"
              className="h-16 w-44 mb-4"
              imageClassName="max-h-full w-full object-contain object-left"
            />
            <p className="text-sm text-gray-400 max-w-xs">
              Your local vegetarian bakery and fast-food shop in Jainamore. Cakes, pizzas, burgers, pastries and gifts.
            </p>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex items-start gap-2">
                <MapPin className="h-4 w-4 mt-0.5 text-green-400 shrink-0" />
                <span>{settings?.address || CAKE_BUSINESS.address}</span>
              </div>
              <a href={`tel:${phone.replace(/[^+0-9]/g,'')}`} className="flex items-center gap-2 hover:text-white">
                <Phone className="h-4 w-4 text-green-400" /> {phone}
              </a>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-green-400" /> {settings?.opening_hours || 'Contact store for hours'}
              </div>
            </div>
          </div>

          {cols.map((col) => (
            <div key={col.title}>
              <h4 className="font-semibold text-white text-sm mb-3">{col.title}</h4>
              <ul className="space-y-2">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link to={l.to} className="text-sm text-gray-400 hover:text-green-400 transition">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="cng-partners mt-8">{partners.map(([label,url])=>url ? <a key={label} href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a> : null)}</div>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-6 border-t border-gray-800 pt-6">
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <ShoppingBag className="h-4 w-4 text-green-400" /> 100% vegetarian
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <Truck className="h-4 w-4 text-green-400" /> Local Delivery
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <Banknote className="h-4 w-4 text-green-400" /> Cash on Delivery
          </div>
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <Heart className="h-4 w-4 text-green-400" /> Local Store
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-1.5 text-center text-xs text-gray-500">
          <span>© 2026 Cake n Gifts. All rights reserved.</span>
          <span className="text-gray-700">|</span>
          <Link to="/credits" className="text-gray-500 transition hover:text-green-400">
            Credits &amp; Development
          </Link>
        </div>
      </div>
    </footer>
  );
}
