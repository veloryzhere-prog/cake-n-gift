import { NavLink, Link, Outlet } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Truck, Package, User, Menu, X, Store, LogOut } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useStore } from '@/store/StoreContext';
import { supabase } from '@/lib/supabase';

const navItems = [
  { to: '/delivery', label: 'Dashboard', icon: Truck, end: true },
  { to: '/delivery/orders', label: 'Assigned Orders', icon: Package },
  { to: '/delivery/profile', label: 'Profile', icon: User },
];

export default function DeliveryLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { signOut, userId } = useStore();
  const [partnerName, setPartnerName] = useState('Delivery Partner');

  useEffect(() => {
    if (!userId) return;
    (async () => {
      const { data } = await supabase
        .from('staff')
        .select('full_name')
        .eq('id', userId)
        .maybeSingle();
      if (data?.full_name) setPartnerName(data.full_name);
    })();
  }, [userId]);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="lg:hidden rounded-lg p-1.5 hover:bg-gray-100">
            {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link to="/delivery" className="flex items-center gap-2">
            <BrandLogo
              variant="mark"
              className="h-8 w-8 shrink-0 overflow-hidden rounded-lg bg-[#020617] p-0.5"
              imageClassName="h-full w-full object-cover"
            />
            <div>
              <div className="font-bold text-gray-900 text-sm">{partnerName}</div>
              <div className="text-[10px] text-gray-500">Delivery Partner · Cake n Gifts</div>
            </div>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/" className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200">
            <Store className="h-3.5 w-3.5" /> View Store
          </Link>
          <button
            onClick={signOut}
            className="flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-100"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </header>

      <div className="flex">
        {sidebarOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />}
        <aside className={`fixed lg:sticky top-[57px] z-30 h-[calc(100vh-57px)] w-56 shrink-0 overflow-y-auto border-r border-gray-200 bg-white transition-transform lg:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <nav className="p-3 space-y-1">
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-orange-50 text-orange-700' : 'text-gray-600 hover:bg-gray-50'}`}>
                <item.icon className="h-5 w-5" /> {item.label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <main className="flex-1 p-4 md:p-6"><Outlet /></main>
      </div>
    </div>
  );
}
