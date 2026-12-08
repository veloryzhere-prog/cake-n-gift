import { motion } from 'framer-motion';
import {
  Code2,
  Palette,
  Crown,
  Mail,
  Phone,
  MapPin,
  Globe,
  ArrowUpRight,
  Cpu,
  Layers,
  Boxes,
  Rocket,
  ArrowLeft,
} from 'lucide-react';
import { useDeveloperLinks } from '@/lib/useStoreConfig';
import { Link } from 'react-router-dom';

export default function Credits() {
  const { links, loading } = useDeveloperLinks();

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-[#0a0a0a]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  const companyName = links?.company_name || 'Veloryz Studios';
  const tagline = links?.company_tagline || 'Development, Design & Technology';
  const experience = links?.experience_text || '2+ Years of Service & Digital Development';
  const location = links?.company_location || 'Bucharest, Romania';
  const ceoName = links?.ceo_name || 'ARYAN RAJ SINGH';
  const ceoTitle = links?.ceo_title || 'Founder & CEO, Veloryz Studios';
  const devTeam = links?.dev_team_name || 'Veloryz Studio Team';
  const devDesc = links?.dev_description || 'Engineered and developed by the Veloryz Studio team with a focus on reliable functionality, scalable architecture, performance and maintainability.';
  const designTeam = links?.design_team_name || 'Veloryz Experts';
  const designDesc = links?.design_description || 'Designed with a focus on premium user experience, clean visual hierarchy, responsive interfaces and customer-friendly shopping experiences.';
  const expert1Name = links?.expert1_name || 'SHIVAM';
  const expert1Role = links?.expert1_role || 'Veloryz Expert / Development & Technology';
  const expert2Name = links?.expert2_name || 'AYUSH';
  const expert2Role = links?.expert2_role || 'Veloryz Expert / Development & Technology';
  const contactEmail = links?.contact_email || 'veloryz.here@gmail.com';
  const contactPhone = links?.contact_phone || '99-55-32-67-40';
  const deliveryCredit = links?.delivery_credit || 'Delivered and integrated by Veloryz Studios';
  const ctaText = links?.cta_text || 'Need a website or digital solution like this?';

  const techStack = [
    { name: 'React 18', category: 'UI Framework' },
    { name: 'TypeScript', category: 'Language' },
    { name: 'Vite', category: 'Build Tool' },
    { name: 'Tailwind CSS', category: 'Styling' },
    { name: 'Framer Motion', category: 'Animation' },
    { name: 'Supabase', category: 'Backend & Database' },
    { name: 'PostgreSQL', category: 'Database' },
    { name: 'Lucide Icons', category: 'Iconography' },
  ];

  const architecture = [
    { label: 'Frontend', desc: 'Customer-facing responsive web application built with React + TypeScript.' },
    { label: 'Backend', desc: 'Supabase providing auth, database, real-time subscriptions, and edge functions.' },
    { label: 'Database', desc: 'PostgreSQL with Row Level Security across products, orders, customers, and settings.' },
    { label: 'Authentication', desc: 'Supabase email/password auth with session management and protected routes.' },
    { label: 'Real-time', desc: 'Order status updates, product catalog, and wishlist sync via Supabase channels.' },
    { label: 'Administration', desc: 'Admin control center for product, order, inventory, and content management.' },
  ];

  const engineeredSystems = [
    'E-commerce storefront', 'Product management', 'Category management', 'Shopping cart',
    'Checkout', 'Order management', 'Order tracking', 'Inventory management',
    'Customer accounts', 'Address management', 'Coupon validation', 'Cash on Delivery',
    'Refund workflow', 'Delivery workflow', 'Admin dashboard', 'Content management',
  ];

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-gray-100">
      <div className="mx-auto max-w-3xl px-6 py-12 md:py-16">
        {/* Back link */}
        <Link
          to="/"
          className="mb-8 inline-flex items-center gap-2 text-sm text-gray-500 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Cake n Gifts
        </Link>

        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-16"
        >
          <span className="font-mono text-xs uppercase tracking-[0.3em] text-green-500">
            /project/credits
          </span>
          <p className="mt-6 text-sm text-gray-500">Built with care by</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-white md:text-5xl">
            {companyName.toUpperCase()}
          </h1>
          <p className="mt-3 text-base font-medium text-green-400">{tagline}</p>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-gray-400">
            Development, design and technology crafted by the Veloryz Studio team for Cake n Gifts.
          </p>
        </motion.div>

        {/* Company info */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.1 }}
          className="mb-12 rounded-xl border border-gray-800 p-6"
        >
          <h2 className="mb-4 font-mono text-xs uppercase tracking-[0.3em] text-gray-500">// company</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-sm font-bold text-white">{companyName}</p>
              <p className="mt-1 text-xs text-gray-500">{tagline}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Experience</p>
              <p className="mt-1 text-sm font-medium text-white">{experience}</p>
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-xs text-gray-500">
                <MapPin className="h-3 w-3" /> Location
              </p>
              <p className="mt-1 text-sm font-medium text-white">{location}</p>
            </div>
          </div>
        </motion.div>

        {/* CEO card — highlighted */}
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.15 }}
          className="mb-12"
        >
          <div className="relative overflow-hidden rounded-2xl border border-green-500/20 bg-gradient-to-br from-green-500/10 to-transparent p-6">
            <div className="absolute -top-8 -right-8 h-32 w-32 rounded-full bg-green-500/10 blur-2xl" />
            <div className="relative flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-green-500/20 ring-1 ring-green-500/30">
                <Crown className="h-7 w-7 text-green-400" />
              </div>
              <div>
                <h2 className="font-mono text-xs uppercase tracking-[0.3em] text-gray-500">CEO</h2>
                <p className="mt-1 text-2xl font-bold text-white">{ceoName}</p>
                <p className="mt-0.5 text-sm text-green-400">{ceoTitle}</p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Development & Design cards */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.2 }}
          className="mb-12 grid gap-6 sm:grid-cols-2"
        >
          <div className="rounded-xl border border-gray-800 p-6">
            <Code2 className="h-6 w-6 text-green-500" />
            <h2 className="mt-3 text-xs font-semibold uppercase tracking-wider text-gray-500">Development</h2>
            <p className="mt-1 text-lg font-bold text-white">{devTeam}</p>
            <p className="mt-3 text-xs leading-relaxed text-gray-400">{devDesc}</p>
          </div>

          <div className="rounded-xl border border-gray-800 p-6">
            <Palette className="h-6 w-6 text-blue-400" />
            <h2 className="mt-3 text-xs font-semibold uppercase tracking-wider text-gray-500">Design</h2>
            <p className="mt-1 text-lg font-bold text-white">{designTeam}</p>
            <p className="mt-3 text-xs leading-relaxed text-gray-400">{designDesc}</p>
          </div>
        </motion.div>

        {/* Expert Team */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.25 }}
          className="mb-12"
        >
          <h2 className="mb-6 font-mono text-xs uppercase tracking-[0.3em] text-gray-500">// veloryz experts</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { name: expert1Name, role: expert1Role },
              { name: expert2Name, role: expert2Role },
            ].map((member) => (
              <div
                key={member.name}
                className="flex items-center gap-4 rounded-xl border border-gray-800 p-5 transition hover:border-gray-600"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-green-500/20 to-blue-500/20 text-lg font-bold text-white ring-1 ring-gray-700">
                  {member.name.charAt(0)}
                </div>
                <div>
                  <p className="text-base font-bold text-white">{member.name}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{member.role}</p>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Technology Stack */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="mb-12"
        >
          <h2 className="mb-6 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.3em] text-gray-500">
            <Cpu className="h-3 w-3" /> technology stack
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {techStack.map((tech) => (
              <div
                key={tech.name}
                className="flex items-center justify-between rounded-lg border border-gray-800 px-4 py-3 transition hover:border-gray-600"
              >
                <span className="text-sm font-medium text-white">{tech.name}</span>
                <span className="font-mono text-xs text-gray-500">{tech.category}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Architecture */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
          className="mb-12"
        >
          <h2 className="mb-6 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.3em] text-gray-500">
            <Layers className="h-3 w-3" /> architecture
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {architecture.map((a) => (
              <div key={a.label} className="rounded-lg border border-gray-800 p-4">
                <p className="text-sm font-semibold text-white">{a.label}</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-400">{a.desc}</p>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Engineered Systems */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 }}
          className="mb-12"
        >
          <h2 className="mb-6 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.3em] text-gray-500">
            <Boxes className="h-3 w-3" /> engineered systems
          </h2>
          <div className="flex flex-wrap gap-2">
            {engineeredSystems.map((s) => (
              <span
                key={s}
                className="rounded-full border border-gray-800 bg-gray-900/50 px-3 py-1.5 text-xs font-medium text-gray-300 transition hover:border-green-500/30 hover:text-white"
              >
                {s}
              </span>
            ))}
          </div>
        </motion.div>

        {/* Delivery credit */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.45 }}
          className="mb-12 rounded-xl border border-gray-800 p-6 text-center"
        >
          <Rocket className="mx-auto h-6 w-6 text-green-500" />
          <h2 className="mt-3 text-xs font-semibold uppercase tracking-wider text-gray-500">Delivery</h2>
          <p className="mt-2 text-lg font-bold text-white">{deliveryCredit}</p>
          <p className="mt-2 text-sm text-gray-400">{experience}</p>
        </motion.div>

        {/* Contact CTA */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="mb-12 rounded-2xl border border-green-500/20 bg-gradient-to-br from-green-500/10 to-transparent p-8"
        >
          <h2 className="text-xl font-bold text-white">{ctaText}</h2>
          <p className="mt-2 text-sm text-gray-400">
            Looking for a custom website, e-commerce platform, digital product or technology solution?
            Connect with the Veloryz Studio team.
          </p>

          <div className="mt-6 space-y-3">
            <a
              href={`mailto:${contactEmail}`}
              className="group flex items-center justify-between rounded-lg border border-gray-800 px-4 py-3 transition hover:border-green-500/30"
            >
              <span className="flex items-center gap-3 text-sm text-gray-300">
                <Mail className="h-4 w-4 text-green-400" /> {contactEmail}
              </span>
              <ArrowUpRight className="h-4 w-4 text-gray-600 transition group-hover:text-green-400" />
            </a>

            <a
              href={`tel:${contactPhone.replace(/-/g, '')}`}
              className="group flex items-center justify-between rounded-lg border border-gray-800 px-4 py-3 transition hover:border-green-500/30"
            >
              <span className="flex items-center gap-3 text-sm text-gray-300">
                <Phone className="h-4 w-4 text-green-400" /> {contactPhone}
              </span>
              <ArrowUpRight className="h-4 w-4 text-gray-600 transition group-hover:text-green-400" />
            </a>

            <div className="flex items-center gap-3 rounded-lg border border-gray-800 px-4 py-3">
              <Globe className="h-4 w-4 text-green-400" />
              <span className="text-sm text-gray-300">{location}</span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href={`mailto:${contactEmail}`}
              className="rounded-xl bg-brand-green px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-800"
            >
              Email Veloryz
            </a>
            <a
              href={`tel:${contactPhone.replace(/-/g, '')}`}
              className="rounded-xl border border-gray-700 px-5 py-2.5 text-sm font-semibold text-gray-200 transition hover:border-gray-500"
            >
              Call Veloryz
            </a>
          </div>
        </motion.div>

        {/* Footer */}
        <div className="border-t border-gray-800 pt-8">
          <p className="text-xs text-gray-600">
            CAKE N GIFTS — 10+ years of business experience, now online.
          </p>
          <p className="mt-1 text-xs text-gray-700">
            Bokaro Steel City, Jharkhand. All rights reserved.
          </p>
          <p className="mt-2 text-xs text-gray-700">
            Development, design & technology by {companyName}.
          </p>
        </div>
      </div>
    </div>
  );
}
