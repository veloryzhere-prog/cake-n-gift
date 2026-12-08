import { NavLink, Link, Outlet } from 'react-router-dom';
import { useState } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Grid3x3,
  Boxes,
  Users,
  Tag,
  Truck,
  BarChart3,
  Settings,
  Menu,
  X,
  Store,
  Code2,
  FileText,
  Flag,
  Shield,
  ScrollText,
  CreditCard,
  Globe,
  Image as ImageIcon,
  Layers,
  Crown,
  LogOut,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useStore } from '@/store/StoreContext';

const navGroups = [
  {
    label: 'Overview',
    items: [
      { to: '/developer', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/developer/health', label: 'System Health', icon: Shield },
      { to: '/developer/audit', label: 'Audit Logs', icon: ScrollText },
    ],
  },
  {
    label: 'Store',
    items: [
      { to: '/developer/orders', label: 'Orders', icon: ShoppingCart },
      { to: '/developer/products', label: 'Products', icon: Package },
      { to: '/developer/categories', label: 'Categories', icon: Grid3x3 },
      { to: '/developer/inventory', label: 'Inventory', icon: Boxes },
      { to: '/developer/customers', label: 'Customers', icon: Users },
    ],
  },
  {
    label: 'Website',
    items: [
      { to: '/developer/homepage', label: 'Homepage Builder', icon: Layers },
      { to: '/developer/content', label: 'Content Manager', icon: FileText },
      { to: '/developer/navigation', label: 'Navigation', icon: Globe },
      { to: '/developer/media', label: 'Media Library', icon: ImageIcon },
    ],
  },
  {
    label: 'Business',
    items: [
      { to: '/developer/delivery', label: 'Delivery', icon: Truck },
      { to: '/developer/payments', label: 'Payments', icon: CreditCard },
      { to: '/developer/settings', label: 'Store Settings', icon: Settings },
      { to: '/developer/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Development',
    items: [
      { to: '/developer/features', label: 'Feature Manager', icon: Flag },
      { to: '/developer/docs', label: 'Documentation', icon: Code2 },
      { to: '/developer/roadmap', label: 'Roadmap', icon: Tag },
    ],
  },
  {
    label: 'Credits',
    items: [
      { to: '/developer/credits', label: 'Developer Credits', icon: Crown },
    ],
  },
];

export default function DeveloperLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { signOut } = useStore();

  const logout = async () => {
    await signOut();
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-gray-100">
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-gray-800 bg-[#0d0d0d] px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSidebarOpen((open) => !open)}
            className="lg:hidden rounded-lg p-1.5 hover:bg-gray-800"
            aria-label="Toggle developer navigation"
          >
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link to="/developer" className="flex items-center gap-2">
            <BrandLogo
              variant="mark"
              className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-[#020617] p-0.5"
              imageClassName="h-full w-full object-cover"
            />
            <div>
              <div className="text-sm font-bold text-white">CAKE N GIFTS</div>
              <div className="text-[10px] text-gray-500">Developer Control Center</div>
            </div>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="flex items-center gap-1.5 rounded-lg bg-gray-800 px-3 py-1.5 text-xs font-semibold text-gray-300 transition hover:bg-gray-700"
          >
            <Store className="h-3.5 w-3.5" /> Open Website
          </Link>
          <button
            onClick={() => void logout()}
            className="flex items-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-400 transition hover:bg-red-500/20"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </header>

      <div className="flex">
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/60 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          />
        )}

        <aside
          className={`fixed lg:sticky top-[57px] z-30 h-[calc(100vh-57px)] w-60 shrink-0 overflow-y-auto border-r border-gray-800 bg-[#0d0d0d] transition-transform lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <nav className="space-y-4 p-3">
            {navGroups.map((group) => (
              <div key={group.label}>
                <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-wider text-gray-600">
                  {group.label}
                </p>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                          isActive
                            ? 'bg-green-500/10 text-green-400'
                            : 'text-gray-500 hover:bg-gray-800 hover:text-gray-300'
                        }`
                      }
                    >
                      <item.icon className="h-5 w-5" />
                      {item.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <main className="flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
