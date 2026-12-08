import { Phone, MapPin, Clock, MessageSquare, Send, MessageCircle, Navigation } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useStoreSettings } from '@/lib/useStoreConfig';

export default function Contact() {
  const { settings, loading } = useStoreSettings();

  const phone = settings?.phone ?? '+91 82521 98090';
  const whatsapp = settings?.whatsapp ?? '';
  const address = settings?.address ?? 'Near Prajapati Market, Jainamore, Bokaro, Jharkhand 829301';
  const hours = settings?.opening_hours ?? 'Contact store for hours';

  const waNumber = whatsapp.replace(/[^0-9]/g, '');

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="mb-2 text-2xl font-bold text-gray-900">Contact Us</h1>
      <p className="mb-6 text-sm font-semibold text-green-600">
        {settings?.trust_statement ?? '100% VEGETARIAN'}
      </p>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Info */}
        <div className="space-y-4">
          <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 text-green-600 shrink-0" />
              <div>
                <h3 className="font-semibold text-gray-900">Store Address</h3>
                <p className="mt-1 text-sm text-gray-600">{address}</p>
              </div>
            </div>
          </div>
          <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-5 w-5 text-green-600 shrink-0" />
              <div>
                <h3 className="font-semibold text-gray-900">Phone</h3>
                <a href={`tel:${phone.replace(/\s/g, '')}`} className="mt-1 block text-sm text-gray-600 hover:text-green-700">
                  {phone}
                </a>
              </div>
            </div>
          </div>
          {whatsapp && <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
            <div className="flex items-start gap-3">
              <MessageCircle className="mt-0.5 h-5 w-5 text-green-600 shrink-0" />
              <div>
                <h3 className="font-semibold text-gray-900">WhatsApp</h3>
                <a
                  href={`https://wa.me/${waNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 block text-sm text-gray-600 hover:text-green-700"
                >
                  {whatsapp}
                </a>
              </div>
            </div>
          </div>}
          <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-5 w-5 text-green-600 shrink-0" />
              <div>
                <h3 className="font-semibold text-gray-900">Store Hours</h3>
                <p className="mt-1 text-sm text-gray-600">Monday – Sunday: {hours}</p>
              </div>
            </div>
          </div>

          {/* Quick action buttons */}
          <div className="grid grid-cols-3 gap-2">
            <a
              href={`tel:${phone.replace(/\s/g, '')}`}
              className="flex flex-col items-center gap-1 rounded-xl bg-brand-green py-3 text-xs font-semibold text-white hover:bg-orange-800"
            >
              <Phone className="h-4 w-4" /> Call
            </a>
            {whatsapp && <a
              href={`https://wa.me/${waNumber}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1 rounded-xl bg-[#25D366] py-3 text-xs font-semibold text-white hover:opacity-90"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>}
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1 rounded-xl bg-blue-600 py-3 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Navigation className="h-4 w-4" /> Directions
            </a>
          </div>
        </div>

        {/* Form */}
        <div className="rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm">
          <h3 className="mb-4 font-bold text-gray-900 flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-green-600" /> Send a Message
          </h3>
          <div className="space-y-4"><p className="text-sm text-gray-600">Send a message using the existing Help Centre. Sign in to start a support conversation.</p><Link to="/help" className="btn-cta inline-flex items-center gap-2"><Send size={16}/> Open Help Centre</Link></div>
        </div>
      </div>
    </div>
  );
}
