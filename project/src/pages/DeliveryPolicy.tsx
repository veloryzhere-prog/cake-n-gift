import { motion } from 'framer-motion';
import { Truck, MapPin, Clock, Package, AlertCircle, Phone, Banknote } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useStoreSettings, useDevSettings } from '@/lib/useStoreConfig';
import { formatPrice } from '@/lib/utils';

export default function DeliveryPolicy() {
  const { settings } = useStoreSettings();
  const { settings: devSettings } = useDevSettings();
  const radius = Number(settings?.delivery_radius_km ?? 3);
  const hours = settings?.opening_hours ?? 'Contact store for hours';
  const deliveryFee = Number(devSettings.delivery_fee ?? 0);
  const freeDeliveryThreshold = Number(devSettings.free_delivery_threshold ?? 199);
  const minimumOrderValue = Number(devSettings.min_order_value ?? 0);
  const codEnabled = devSettings.cod_enabled !== 'false';

  const sections = [
    {
      icon: MapPin,
      title: 'Delivery Area',
      content: `Delivery is available within the configured service radius of approximately ${Number.isFinite(radius) ? radius : 3} km from the store. At checkout, provide the delivery address and capture its map location. The system checks the location against the store coordinates; addresses outside the service area cannot be submitted for delivery.`,
    },
    {
      icon: Clock,
      title: 'Store Hours & Delivery Timing',
      content: `The store's configured opening hours are ${hours}. Delivery times depend on order volume, traffic, weather, product availability, and address accuracy. The website does not guarantee a fixed number of minutes for arrival. Follow the order status for progress and contact the store if you need an update.`,
    },
    {
      icon: Truck,
      title: 'Delivery Charges',
      content: freeDeliveryThreshold > 0
        ? `The current configured delivery fee is ${formatPrice(deliveryFee)}. The fee is waived when the item subtotal reaches ${formatPrice(freeDeliveryThreshold)}. Any applicable fee is displayed in checkout before you place the order.`
        : 'Current settings waive delivery fees for all item subtotals. Checkout displays the final total before you place the order.',
    },
    {
      icon: Package,
      title: 'Order Preparation & Tracking',
      content: 'After you place an order, the store reviews it and updates its status as it is handled. Available progress states include Pending, Confirmed, Preparing, Ready for Delivery, Out for Delivery, and Delivered. View the latest saved status from your Orders page; status updates are not a live GPS map.',
    },
    {
      icon: AlertCircle,
      title: 'Failed Delivery',
      content: 'Please make sure someone can receive the order at the address and that the phone number is reachable. If nobody is available or the address cannot be found, contact the store promptly. The store will update the order based on its status; a delivery attempt does not automatically create a refund.',
    },
    {
      icon: Banknote,
      title: 'Payment & Minimum Order',
      content: `${codEnabled ? 'Cash on Delivery is currently enabled and is the only payment method supported by checkout.' : 'Cash on Delivery is currently disabled; checkout will not accept COD orders.'} ${minimumOrderValue > 0 ? `The configured minimum order value is ${formatPrice(minimumOrderValue)}.` : 'No minimum order value is currently configured.'} The final amount and any COD limits are shown or enforced at checkout.`,
    },
    {
      icon: Phone,
      title: 'Address Changes & Cancellations',
      content: 'Enter the complete address, postal code, phone number, and a useful landmark before placing an order. Customers can request cancellation from My Orders while the order is still in an eligible pre-dispatch status. Once it is out for delivery, contact the store immediately; cancellation is no longer available through the customer flow.',
    },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50">
          <Truck className="h-5 w-5 text-blue-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Delivery Policy</h1>
      </div>
      <p className="mb-6 text-sm text-gray-500">Service area, fees, hours, and order requirements are based on the store’s current settings. The checkout total and eligibility check are authoritative.</p>

      <div className="space-y-4">
        {sections.map((s, i) => (
          <motion.div
            key={s.title}
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.05 }}
            className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50">
                <s.icon className="h-5 w-5 text-blue-600" />
              </div>

              <div className="mt-6 rounded-2xl bg-green-50 p-5">
                <p className="text-sm leading-relaxed text-green-900">
                  Need help with an address or delivery? Call <a href="tel:+918252198090" className="font-semibold underline">+91 82521 98090</a> or use the <Link to="/contact" className="font-semibold underline">Contact page</Link>. Please include your order number if you have already ordered.
                </p>
              </div>
              <div>
                <h2 className="font-semibold text-gray-900">{s.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{s.content}</p>
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
