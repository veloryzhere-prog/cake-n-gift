import { motion } from 'framer-motion';
import { MapPin, Phone, MessageCircle, Truck, Heart, ShoppingBag, Users, Clock, Banknote, PackageCheck } from 'lucide-react';
import { useStoreSettings, useDevSettings } from '@/lib/useStoreConfig';
import BrandLogo from '@/components/BrandLogo';
import { Link } from 'react-router-dom';

export default function About() {
  const { settings, loading } = useStoreSettings();
  const { settings: devSettings } = useDevSettings();

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-6">
        <div className="h-64 animate-pulse rounded-2xl bg-gray-100" />
      </div>
    );
  }

  const storeName = settings?.store_name ?? 'CAKE N GIFTS';
  const trustStatement = settings?.trust_statement ?? '100% VEGETARIAN';
  const aboutText = settings?.about_text?.trim() ||
    `${storeName} is a vegetarian bakery and fast-food shop serving Jainamore and nearby parts of Bokaro Steel City. This online shop makes it easier to browse the store's listed products, check prices and availability, place an order, and follow its status. Delivery eligibility is checked using the address location at checkout.`;
  const phone = settings?.phone ?? '+91 82521 98090';
  const whatsapp = settings?.whatsapp ?? '';
  const address = settings?.address ?? 'Near Prajapati Market, Jainamore, Bokaro, Jharkhand 829301';
  const hours = settings?.opening_hours ?? 'Contact store for hours';
  const radius = Number(settings?.delivery_radius_km ?? 3);
  const deliveryFee = Number(devSettings.delivery_fee ?? 0);
  const freeDeliveryThreshold = Number(devSettings.free_delivery_threshold ?? 199);
  const minimumOrderValue = Number(devSettings.min_order_value ?? 0);
  const codEnabled = devSettings.cod_enabled !== 'false';

  const values = [
    { icon: Heart, title: 'A local shop', desc: `Cake n Gifts is based in ${address}, with delivery offered only inside the configured service radius.` },
    { icon: PackageCheck, title: 'Clear product information', desc: 'The catalog displays the product name, unit, current listed price, availability, and any description supplied by the store.' },
    { icon: Truck, title: 'Address-checked delivery', desc: 'Enter and pin your delivery location at checkout. The system checks it against the store’s delivery area before accepting an order.' },
    { icon: Users, title: 'Order updates', desc: 'Follow order progress from your account. Contact the store if you need help with an order or delivery address.' },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8 overflow-hidden rounded-3xl bg-gradient-to-br from-green-50 via-white to-blue-50 p-8 ring-1 ring-gray-100"
      >
        <BrandLogo
          variant="wordmark"
          href={null}
          className="relative mb-4 h-16 w-48"
          imageClassName="max-h-full w-full object-contain"
        />
        <h1 className="text-3xl font-bold text-gray-900">About {storeName}</h1>
        <p className="mt-3 text-base leading-relaxed text-gray-600">{aboutText}</p>
      </motion.div>

      {/* Trust badge */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.2 }}
        className="mb-8 flex flex-col items-center rounded-2xl bg-gray-900 py-8 text-center"
      >
        <span className="text-4xl font-extrabold text-white">{trustStatement}</span>
        <p className="mt-2 text-sm font-medium text-green-400">A local bakery and fast-food shop with online ordering and local delivery.</p>
      </motion.div>

      {/* Our Story */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        className="mb-8 rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm"
      >
        <h2 className="mb-3 text-xl font-bold text-gray-900">A neighborhood shop, now online</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          {storeName} serves customers from its store in {address}. The online catalog is connected
          to the store’s product and stock records, so the items, units, and listed prices you see
          are intended to reflect what the shop currently offers. Availability can change while
          you shop; the final stock and price checks happen again when an order is submitted.
          {trustStatement ? ` ${trustStatement}.` : ''}
        </p>
      </motion.div>

      <section className="mb-8 rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm">
        <h2 className="mb-4 text-xl font-bold text-gray-900">How shopping and delivery work</h2>
        <ol className="grid gap-4 sm:grid-cols-2">
          {[
            ['1', 'Browse the catalog', 'Choose from the items currently listed by the store. Product units, prices, and stock indicators appear on the product cards and product pages.'],
            ['2', 'Add your delivery location', 'Select a saved address or enter one at checkout. Checkout asks for a map location so the service-area check can be applied.'],
            ['3', 'Review the complete total', `The checkout shows item totals, any accepted coupon, and the delivery fee before you confirm. The configured minimum order is ${minimumOrderValue > 0 ? `₹${minimumOrderValue}` : 'not set'}.`],
            ['4', codEnabled ? 'Pay when delivered' : 'Check checkout availability', codEnabled ? 'Cash on Delivery is the payment method currently supported by this shop. Keep the order total ready when the delivery arrives.' : 'Cash on Delivery is currently disabled. Check checkout for current order availability before preparing a basket.'],
          ].map(([number, title, description]) => (
            <li key={number} className="flex gap-3 rounded-xl bg-gray-50 p-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-100 text-sm font-bold text-green-700">{number}</span>
              <div>
                <h3 className="font-semibold text-gray-900">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mb-8 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl bg-green-50 p-5">
          <div className="flex items-center gap-2 font-semibold text-green-900"><MapPin className="h-5 w-5" /> Delivery coverage</div>
          <p className="mt-2 text-sm leading-relaxed text-green-900">
            Delivery is limited to approximately {Number.isFinite(radius) ? radius : 3} km from the configured store location. Checkout uses the captured location to determine whether an address is inside the service area; an address text alone may not be enough.
          </p>
          <p className="mt-2 text-sm text-green-900">
            {freeDeliveryThreshold > 0
              ? `The current free-delivery threshold is ₹${freeDeliveryThreshold}; below it, the configured delivery fee is ₹${deliveryFee}.`
              : 'Current settings waive delivery fees for all item subtotals.'}
          </p>
        </div>
        <div className="rounded-2xl bg-blue-50 p-5">
          <div className="flex items-center gap-2 font-semibold text-blue-900"><Clock className="h-5 w-5" /> Store and order information</div>
          <p className="mt-2 text-sm leading-relaxed text-blue-900">Store hours: {hours}. Delivery timing can vary with order volume, traffic, weather, and address accuracy; the shop does not promise a fixed arrival time on this page.</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-blue-900">
            <Banknote className="h-4 w-4 shrink-0" />
            {codEnabled ? 'Cash on Delivery is currently enabled.' : 'Cash on Delivery is currently disabled.'}
          </p>
        </div>
      </section>

      {/* Our Values */}
      <div className="mb-8">
        <h2 className="mb-4 text-xl font-bold text-gray-900">Our Values</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {values.map((v, i) => (
            <motion.div
              key={v.title}
              initial={{ opacity: 0, y: 15 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="flex gap-3 rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50">
                <v.icon className="h-5 w-5 text-green-600" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900">{v.title}</h3>
                <p className="mt-1 text-sm text-gray-600">{v.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Store info */}
      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        className="mb-8 grid gap-4 sm:grid-cols-3"
      >
        <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
          <MapPin className="h-5 w-5 text-green-600" />
          <h3 className="mt-2 font-semibold text-gray-900">Store Location</h3>
          <p className="mt-1 text-sm text-gray-600">{address}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
          <Phone className="h-5 w-5 text-green-600" />
          <h3 className="mt-2 font-semibold text-gray-900">Phone</h3>
          <a href={`tel:${phone.replace(/\s/g, '')}`} className="mt-1 block text-sm text-gray-600 hover:text-green-700">
            {phone}
          </a>
        </div>
        <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
          <MessageCircle className="h-5 w-5 text-green-600" />
          <h3 className="mt-2 font-semibold text-gray-900">WhatsApp</h3>
          {whatsapp && <a
            href={`https://wa.me/${whatsapp.replace(/[^0-9]/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 block text-sm text-gray-600 hover:text-green-700"
          >
            {whatsapp}
          </a>}
        </div>
      </motion.div>

      {/* CTA */}
      <div className="flex flex-wrap gap-3">
        <Link
          to="/products"
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-green py-3 text-sm font-semibold text-white hover:bg-orange-800"
        >
          <ShoppingBag className="h-4 w-4" /> Start Shopping
        </Link>
        <Link
          to="/contact"
          className="flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-gray-200 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
        >
          Contact Us
        </Link>
      </div>
    </div>
  );
}
