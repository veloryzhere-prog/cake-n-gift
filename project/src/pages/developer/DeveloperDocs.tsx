import { motion } from 'framer-motion';
import {
  Code2,
  Database,
  Lock,
  Cloud,
  Layers,
  Boxes,
  GitBranch,
  Server,
  Cpu,
  FileText,
} from 'lucide-react';

const sections = [
  {
    icon: Layers,
    title: 'Project Architecture',
    content: 'Cake n Gifts is a full-stack quick-commerce web application. The frontend is a React 18 + TypeScript SPA built with Vite. The backend is Supabase (PostgreSQL + Auth + Realtime + Storage + Edge Functions). The customer-facing site and the developer control center share the same database as the single source of truth.',
  },
  {
    icon: Database,
    title: 'Database Structure',
    items: [
      'products — product catalog with price, stock, images, bestseller/featured flags',
      'categories — category tree with sort ordering and visibility',
      'orders — order lifecycle with status tracking and cancellation support',
      'order_items — line items per order',
      'addresses — customer delivery addresses',
      'offers — promotional banners and deal cards',
      'coupons — discount codes with usage limits',
      'reviews — customer product reviews and ratings',
      'wishlist — saved products per customer',
      'refund_requests — post-delivery refund workflow',
      'store_settings — business info, contact, hours, social links',
      'legal_pages — privacy, terms, cookies content',
      'developer_links — Veloryz Studios credit info',
      'homepage_sections — ordered, toggleable homepage CMS blocks',
      'feature_flags — enable/disable features with metadata',
      'dev_settings — key-value store for all developer settings',
      'audit_log — admin/developer action tracking',
    ],
  },
  {
    icon: Lock,
    title: 'Authentication',
    content: 'Supabase email/password authentication. Customer sessions are managed by the StoreContext. The /developer route requires a valid Supabase session AND a sessionStorage flag set at login. Row Level Security (RLS) is enabled on all tables with per-table policies.',
  },
  {
    icon: Cloud,
    title: 'Storage & Images',
    content: 'Product and category images are served from external CDN URLs (Pexels stock photos). Supabase Storage is available for user-uploaded content. All image URLs are stored in the database and can be changed from the developer panel without code changes.',
  },
  {
    icon: Cpu,
    title: 'Technology Stack',
    items: [
      'React 18 — UI framework',
      'TypeScript — type-safe development',
      'Vite — build tool and dev server',
      'Tailwind CSS — utility-first styling',
      'Framer Motion — animations and transitions',
      'Supabase — backend, database, auth, realtime',
      'PostgreSQL — relational database with RLS',
      'Lucide React — icon library',
    ],
  },
  {
    icon: Server,
    title: 'Real-time Updates',
    content: 'Supabase realtime channels are used for order status synchronization. When admin changes an order status, the customer order tracking page updates automatically via a postgres_changes subscription. No page refresh required.',
  },
  {
    icon: GitBranch,
    title: 'Feature Module Architecture',
    content: 'Features are managed through the feature_flags table. Each flag has a status (active, not_configured, not_installed) that accurately reflects whether the functionality exists. Toggling a flag only controls UI visibility of existing functionality — it does not create new backend capabilities.',
  },
  {
    icon: Boxes,
    title: 'CMS & Content Management',
    content: 'Homepage sections are stored in homepage_sections with sort_order, is_enabled, and per-section config. The homepage renders sections dynamically from this table. Developer settings (delivery, payment, appearance, etc.) are stored as key-value pairs in dev_settings. Legal pages (privacy, terms) are editable through legal_pages.',
  },
  {
    icon: Code2,
    title: 'Edge Functions',
    content: 'Supabase Edge Functions (Deno runtime) are available for server-side operations that require service-role access. All edge functions must include CORS headers. Current edge function capabilities can be extended for WhatsApp webhooks, payment verification, and automated notifications.',
  },
  {
    icon: FileText,
    title: 'Deployment',
    content: 'The application is deployed as a static SPA (Vite build output). Environment variables for Supabase (URL, anon key) are pre-configured. The database and auth are managed by Supabase. No server-side process is required for the frontend — all data operations go through the Supabase client.',
  },
];

export default function DeveloperDocs() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <Code2 className="h-5 w-5 text-green-400" /> Developer Documentation
        </h1>
        <p className="mt-1 text-sm text-gray-500">Architecture, database structure, and technical reference</p>
      </div>

      <div className="space-y-4">
        {sections.map((section, i) => (
          <motion.div
            key={section.title}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="rounded-xl border border-gray-800 bg-gray-900/50 p-5"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-800">
                <section.icon className="h-5 w-5 text-green-400" />
              </div>
              <div className="flex-1">
                <h2 className="text-sm font-bold text-white">{section.title}</h2>
                {section.content && (
                  <p className="mt-2 text-xs leading-relaxed text-gray-400">{section.content}</p>
                )}
                {section.items && (
                  <ul className="mt-2 space-y-1.5">
                    {section.items.map((item, j) => (
                      <li key={j} className="flex gap-2 text-xs text-gray-400">
                        <span className="text-green-500 font-mono">$</span>
                        <span className="font-mono">{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
