import { motion } from 'framer-motion';
import { RotateCcw, Clock, XCircle, CheckCircle2, AlertCircle } from 'lucide-react';

export default function RefundPolicy() {
  const sections = [
    {
      icon: CheckCircle2,
      title: 'Refund Eligibility',
      content: 'Refunds are available within 12 hours after delivery. Refunds are applicable only for expired products or defective/damaged products. If you receive an expired or damaged item, please contact us immediately with your order number and a photo of the product.',
    },
    {
      icon: XCircle,
      title: 'Non-Refundable Items',
      content: 'Refunds are NOT applicable merely because a customer changes their mind or does not like a product. Ordinary fresh produce, vegetables, and fruits are not eligible for refunds solely due to personal preference or change of mind.',
    },
    {
      icon: RotateCcw,
      title: 'How to Request a Refund',
      content: 'Contact the store within 12 hours of delivery with your order number, the affected product, a clear description of the issue, and a photo when possible. Use the Help Center, phone, or WhatsApp links on this website. The store will review the information and tell you the next step.',
    },
    {
      icon: Clock,
      title: 'Refund Processing Time',
      content: 'Cash on Delivery is the payment method currently supported by checkout. Refund requests are reviewed by the store; any approved refund method and timing will be confirmed directly with you. This website does not currently initiate an automatic refund to a card or UPI payment.',
    },
    {
      icon: AlertCircle,
      title: 'Refund Review Process',
      content: 'The store may ask for additional information to assess the issue. A request is not approved until the store confirms its decision.',
    },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50">
          <RotateCcw className="h-5 w-5 text-orange-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Refund & Return Policy</h1>
      </div>
      <p className="mb-6 text-sm text-gray-500">For a product issue, contact the store promptly and include your order number so the team can review the correct purchase.</p>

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
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50">
                <s.icon className="h-5 w-5 text-orange-600" />
              </div>
              <div>
                <h2 className="font-semibold text-gray-900">{s.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-gray-600">{s.content}</p>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="mt-6 rounded-2xl bg-green-50 p-5">
        <p className="text-sm text-green-800">
          <strong>Need help?</strong> For refund-related questions, call us at{' '}
          <a href="tel:+918252198090" className="font-semibold underline">+91 82521 98090</a>{' '}
          or message us on WhatsApp.
        </p>
      </div>
    </div>
  );
}
