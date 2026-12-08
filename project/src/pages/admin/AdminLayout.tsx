import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  PanelLeft,
  BarChart3,
  Boxes,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ClipboardCheck,
  Command,
  Grid3X3,
  Image as ImageIcon,
  Layers3,
  LayoutDashboard,
  Loader2,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Plus,
  Search,
  Settings,
  ShoppingCart,
  ShieldCheck,
  ScanLine,
  Star,
  Store,
  Tag,
  Ticket,
  Truck,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useStore } from '@/store/StoreContext';
import { supabase } from '@/lib/supabase';

type AdminNavigationItem = {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
  end?: boolean;
  keywords?: string[];
  permission?: string;
  anyPermissions?: string[];
};

type AdminNavigationGroup = {
  label: string;
  items: AdminNavigationItem[];
};

const navigationGroups: AdminNavigationGroup[] = [
  {
    label: 'Command',
    items: [
      { to: '/admin', label: 'Overview', description: 'Business summary and operational priorities', icon: LayoutDashboard, end: true, permission: 'dashboard.read', keywords: ['dashboard', 'home', 'metrics'] },
    ],
  },
  {
    label: 'Commerce operations',
    items: [
      { to: '/admin/orders', label: 'Kitchen orders', description: 'Order queue, status and customer purchases', icon: ShoppingCart, permission: 'orders.read', keywords: ['sales', 'purchases'] },
      { to: '/admin/pos', label: 'Point of sale', description: 'Create an in-store sale', icon: ScanLine, permission: 'pos.use', keywords: ['pos', 'checkout', 'scan'] },
      { to: '/admin/delivery', label: 'Fulfilment & delivery', description: 'Assignments and delivery progress', icon: Truck, permission: 'fulfilment.read', keywords: ['dispatch', 'courier'] },
    ],
  },
  {
    label: 'Catalogue & stock',
    items: [
      { to: '/admin/products', label: 'Menu items', description: 'Product information, variants and availability', icon: Package, permission: 'catalogue.read', keywords: ['catalogue', 'sku'] },
      { to: '/admin/categories', label: 'Food categories', description: 'Category hierarchy and merchandising groups', icon: Grid3X3, permission: 'categories.read' },
      { to: '/admin/collections', label: 'Collections', description: 'Curated and rule-based product merchandising', icon: Layers3, permission: 'catalogue.read', keywords: ['merchandising', 'featured', 'groups'] },
      { to: '/admin/inventory', label: 'Inventory', description: 'Stock balances, movements and adjustments', icon: Boxes, permission: 'inventory.read', keywords: ['warehouse', 'stock'] },
      { to: '/admin/purchasing', label: 'Purchasing & receiving', description: 'Suppliers, purchase orders and receipts', icon: ClipboardList, permission: 'procurement.read', keywords: ['procurement', 'supplier'] },
    ],
  },
  {
    label: 'Storefront & growth',
    items: [
      { to: '/admin/homepage', label: 'Homepage builder', description: 'Control the customer-facing homepage sections', icon: Layers3, permission: 'homepage.read', keywords: ['content', 'sections', 'cms'] },
      { to: '/admin/website-builder', label: 'Visual website builder', description: 'Build pages, layouts, themes, animations and promotions', icon: LayoutDashboard, permission: 'homepage.read', keywords: ['wix', 'visual', 'drag', 'drop', 'design', 'ads', 'motion'] },
      { to: '/admin/media', label: 'Media library', description: 'Manage website image slots and creative assets', icon: ImageIcon, permission: 'media.read', keywords: ['images', 'assets', 'graphics'] },
      { to: '/admin/marketing', label: 'Campaign studio', description: 'Banners, announcements and promotional campaigns', icon: Megaphone, permission: 'marketing.read', keywords: ['advertising', 'ads', 'slider'] },
      { to: '/admin/offers', label: 'Offers', description: 'Product and customer-facing offers', icon: Tag, permission: 'offers.read', keywords: ['discounts'] },
      { to: '/admin/coupons', label: 'Coupons', description: 'Coupon eligibility and redemption controls', icon: Ticket, permission: 'coupons.read', keywords: ['promo codes'] },
    ],
  },
  {
    label: 'Customers & insight',
    items: [
      { to: '/admin/customers', label: 'Customers', description: 'Customer records and purchase history', icon: Users, permission: 'customers.read' },
      { to: '/admin/reviews', label: 'Reviews', description: 'Customer feedback and moderation', icon: Star, permission: 'reviews.read' },
      { to: '/admin/analytics', label: 'Analytics', description: 'Sales, product and operational reporting', icon: BarChart3, permission: 'analytics.read', keywords: ['reports', 'performance'] },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/admin/staff', label: 'Staff & access', description: 'Staff accounts and business roles', icon: UserCog, permission: 'staff.read', keywords: ['team', 'permissions'] },
      { to: '/admin/access', label: 'Access control', description: 'Role definitions and granular permissions', icon: ShieldCheck, permission: 'staff.permissions.manage', keywords: ['rbac', 'roles', 'permissions'] },
      { to: '/admin/approvals', label: 'Approval queue', description: 'Submit or review sensitive-operation requests', icon: ClipboardCheck, anyPermissions: ['system.approvals.review', 'system.approvals.request'], keywords: ['approvals', 'review', 'sensitive'] },
      { to: '/admin/settings', label: 'Store settings', description: 'Store information and operating configuration', icon: Settings, permission: 'system.settings.read', keywords: ['configuration'] },
    ],
  },
];

type RecordSearchResult = {
  id: string;
  label: string;
  description: string;
  to: string;
  icon: LucideIcon;
  group: 'Records';
};

export default function AdminLayout() {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('tds_admin_sidebar_collapsed') === 'true'; } catch { return false; }
  });
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandIndex, setCommandIndex] = useState(0);
  const [recordResults, setRecordResults] = useState<RecordSearchResult[]>([]);
  const [recordSearchLoading, setRecordSearchLoading] = useState(false);
  const [recordSearchMessage, setRecordSearchMessage] = useState('');
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const { signOut, hasPermission } = useStore();
  const location = useLocation();
  const navigate = useNavigate();
  const canSearchProducts = hasPermission('catalogue.read');
  const canSearchOrders = hasPermission('orders.read');
  const canSearchCustomers = hasPermission('customers.read');

  useEffect(() => {
    try { localStorage.setItem('tds_admin_sidebar_collapsed', String(sidebarCollapsed)); } catch { /* preference storage is optional */ }
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!commandOpen) return;
    const frame = window.requestAnimationFrame(() => commandInputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [commandOpen]);

  useEffect(() => {
    if (!commandOpen) {
      setRecordResults([]);
      setRecordSearchLoading(false);
      setRecordSearchMessage('');
      return;
    }
    const term = commandQuery.trim().replace(/\s+/g, ' ').slice(0, 80);
    if (term.length < 2) {
      setRecordResults([]);
      setRecordSearchLoading(false);
      setRecordSearchMessage('Type at least 2 characters to search records.');
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setRecordSearchLoading(true);
      setRecordSearchMessage('');
      const requests: PromiseLike<{ kind: 'products' | 'orders' | 'customers'; result: any }>[] = [];
      if (canSearchProducts) {
        // Use parameterized PostgREST filters per column rather than building an
        // .or() filter expression from user input.
        requests.push(Promise.all([
          supabase.from('products').select('id,name,sku,barcode').ilike('name', `%${term}%`).limit(5),
          supabase.from('products').select('id,name,sku,barcode').ilike('sku', `%${term}%`).limit(5),
          supabase.from('products').select('id,name,sku,barcode').ilike('barcode', `%${term}%`).limit(5),
        ]).then(([byName, bySku, byBarcode]) => {
          const rows = new Map<string, { id: string; name: string; sku: string | null; barcode: string | null }>();
          for (const row of [...(byName.data || []), ...(bySku.data || []), ...(byBarcode.data || [])]) rows.set(row.id, row);
          return { kind: 'products' as const, result: { data: [...rows.values()], error: byName.error || bySku.error || byBarcode.error } };
        }));
      }
      if (canSearchOrders) {
        requests.push(supabase.from('orders').select('id,order_number,status,total').ilike('order_number', `%${term}%`).order('created_at', { ascending: false }).limit(5).then((result) => ({ kind: 'orders' as const, result })));
      }
      if (canSearchCustomers) {
        requests.push(supabase.rpc('get_customer_summaries', { p_limit: 5, p_offset: 0, p_search: term }).then((result) => ({ kind: 'customers' as const, result })));
      }

      try {
        const results = await Promise.all(requests);
        if (!active) return;
        const mapped: RecordSearchResult[] = [];
        let hadError = false;
        for (const item of results) {
          if (item.result.error) { hadError = true; continue; }
          if (item.kind === 'products') {
            for (const row of (item.result.data || []) as { id: string; name: string; sku: string | null; barcode: string | null }[]) {
              mapped.push({ id: `product-${row.id}`, label: row.name, description: [row.sku ? `SKU ${row.sku}` : '', row.barcode ? `Barcode ${row.barcode}` : ''].filter(Boolean).join(' · ') || 'Product record', to: `/admin/products?q=${encodeURIComponent(row.name)}`, icon: Package, group: 'Records' });
            }
          } else if (item.kind === 'orders') {
            for (const row of (item.result.data || []) as { id: string; order_number: string; status: string; total: number }[]) {
              mapped.push({ id: `order-${row.id}`, label: `Order #${row.order_number}`, description: `${row.status} · ₹${Number(row.total || 0).toLocaleString('en-IN')}`, to: `/admin/orders?q=${encodeURIComponent(row.order_number)}`, icon: ShoppingCart, group: 'Records' });
            }
          } else {
            for (const row of (item.result.data || []) as { id: string; full_name: string | null; email: string | null; phone: string | null }[]) {
              mapped.push({ id: `customer-${row.id}`, label: row.full_name || row.email || row.phone || 'Customer', description: [row.email, row.phone].filter(Boolean).join(' · ') || 'Customer record', to: `/admin/customers?q=${encodeURIComponent(term)}`, icon: Users, group: 'Records' });
            }
          }
        }
        setRecordResults(mapped.slice(0, 12));
        setRecordSearchMessage(hadError ? 'Some record types could not be searched. Check your access or connection.' : '');
      } catch (error) {
        if (active) {
          console.error('Admin global record search failed', error);
          setRecordResults([]);
          setRecordSearchMessage('Record search is temporarily unavailable.');
        }
      } finally {
        if (active) setRecordSearchLoading(false);
      }
    }, 260);

    return () => { active = false; window.clearTimeout(timer); };
  }, [commandOpen, commandQuery, canSearchProducts, canSearchOrders, canSearchCustomers]);

  const visibleNavigationGroups = navigationGroups.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.permission ? hasPermission(item.permission) : (item.anyPermissions || []).some(hasPermission)),
  })).filter((group) => group.items.length > 0);
  const visibleNavigationItems = visibleNavigationGroups.flatMap((group) => group.items);

  const page = visibleNavigationItems.find((item) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
  );

  const commands = useMemo(() => {
    const query = commandQuery.trim().toLowerCase();
    const items = [
      ...visibleNavigationItems.map((item) => ({
        label: item.label,
        description: item.description,
        to: item.to,
        keywords: [item.label, item.description, ...(item.keywords || [])].join(' ').toLowerCase(),
        icon: item.icon,
        group: 'Navigate',
        permission: item.permission,
        anyPermissions: item.anyPermissions,
      })),
      {
        label: 'Open product catalogue',
        description: 'Manage products, variants and availability',
        to: '/admin/products',
        keywords: 'create add new product catalogue sku',
        icon: Plus,
        group: 'Quick actions',
        permission: 'catalogue.read',
        anyPermissions: undefined,
      },
      {
        label: 'Review incoming orders',
        description: 'Open the order operations queue',
        to: '/admin/orders',
        keywords: 'incoming new pending orders review',
        icon: ShoppingCart,
        group: 'Quick actions',
        permission: 'orders.read',
        anyPermissions: undefined,
      },
      {
        label: 'Open campaign studio',
        description: 'Manage banners and promotional campaigns',
        to: '/admin/marketing',
        keywords: 'new campaign banner advertisement promotion',
        icon: Megaphone,
        group: 'Quick actions',
        permission: 'marketing.read',
        anyPermissions: undefined,
      },
      {
        label: 'Review stock levels',
        description: 'Open inventory management',
        to: '/admin/inventory',
        keywords: 'stock low inventory warehouse adjustment',
        icon: Boxes,
        group: 'Quick actions',
        permission: 'inventory.read',
        anyPermissions: undefined,
      },
    ];
    const authorizedItems = items.filter((item) => item.permission ? hasPermission(item.permission) : (item.anyPermissions || []).some(hasPermission));
    const matchedCommands = query ? authorizedItems.filter((item) => item.keywords.includes(query)) : authorizedItems;
    const records: RecordSearchResult[] = recordResults;
    return [...matchedCommands, ...records];
  }, [commandQuery, hasPermission, visibleNavigationItems, recordResults]);

  useEffect(() => {
    setCommandIndex((index) => Math.min(index, Math.max(0, commands.length - 1)));
  }, [commands.length]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTyping = target instanceof HTMLElement && (
        target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
      );
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen(true);
        setCommandQuery('');
        setCommandIndex(0);
      } else if (event.key === '/' && !isTyping) {
        event.preventDefault();
        setCommandOpen(true);
        setCommandQuery('');
        setCommandIndex(0);
      } else if (event.key === 'Escape') {
        setCommandOpen(false);
        setMobileNavigationOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const runCommand = (path: string) => {
    setCommandOpen(false);
    setCommandQuery('');
    navigate(path);
  };

  const handleCommandKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCommandIndex((index) => Math.min(index + 1, Math.max(0, commands.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCommandIndex((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter' && commands[commandIndex]) {
      event.preventDefault();
      runCommand(commands[commandIndex].to);
    }
  };

  const handleCommandDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const dialog = event.currentTarget;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>('input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'))
      .filter((element) => element.offsetParent !== null);
    if (!focusable.length) { event.preventDefault(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };

  const logout = async () => {
    await signOut();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="admin-shell min-h-screen bg-[#f6f6f2] text-[#20241f]">
      <a href="#admin-main" className="admin-skip-link">Skip to main content</a>
      <header className="sticky top-0 z-40 flex h-[68px] items-center justify-between border-b border-[#e8e7df] bg-white/95 px-4 backdrop-blur-xl sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileNavigationOpen((open) => !open)}
            aria-label={mobileNavigationOpen ? 'Close admin navigation' : 'Open admin navigation'}
            aria-expanded={mobileNavigationOpen}
            className="rounded-xl p-2 text-[#5d655d] transition hover:bg-[#f4f4ef] lg:hidden"
          >
            {mobileNavigationOpen ? <X size={19} /> : <Menu size={19} />}
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-xl p-2 text-[#5d655d] transition hover:bg-[#f4f4ef] lg:inline-flex"
          >
            <PanelLeft size={18} />
          </button>
          <Link to="/admin" className="flex min-w-0 items-center gap-2.5">
            <BrandLogo
              variant="mark"
              className="h-9 w-9 shrink-0 overflow-hidden rounded-xl bg-[#173b2c] p-0.5"
              imageClassName="h-full w-full object-cover"
            />
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-black tracking-[0.12em] text-[#202820]">CAKE N GIFTS</span>
              <span className="block text-[10px] font-medium text-[#8b9188]">Kitchen & commerce centre</span>
            </span>
          </Link>
        </div>

        <div className="mx-4 hidden max-w-xl flex-1 md:block">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="group flex h-10 w-full items-center gap-3 rounded-xl border border-[#e9e9e2] bg-[#fafaf7] px-3 text-left text-sm text-[#8b9188] transition hover:border-[#d8d8cd] hover:bg-white"
          >
            <Search size={16} />
            <span className="flex-1">Search products, orders, customers, settings...</span>
            <span className="rounded-md border border-[#e3e3da] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#777f75]">Ctrl K</span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Open command search"
            className="rounded-xl p-2 text-[#687168] transition hover:bg-[#f4f4ef] md:hidden"
          >
            <Search size={18} />
          </button>
          <Link to="/" className="hidden items-center gap-2 rounded-xl border border-[#e7e7df] px-3 py-2 text-xs font-semibold text-[#4f594f] transition hover:bg-[#f8f8f4] sm:inline-flex">
            <Store size={14} /> View store
          </Link>
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#f6f0ed] px-3 py-2 text-xs font-semibold text-[#9a5847] transition hover:bg-[#f2e8e3]"
          >
            <LogOut size={14} /> <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-68px)]">
        <AnimatePresence>
          {mobileNavigationOpen && (
            <motion.button
              type="button"
              aria-label="Close navigation overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileNavigationOpen(false)}
              className="fixed inset-0 z-30 bg-[#242424]/35 lg:hidden"
            />
          )}
        </AnimatePresence>

        <aside
          className={`fixed bottom-0 left-0 top-[68px] z-40 flex w-[278px] flex-col border-r border-[#e8e7df] bg-white transition-[transform,width] duration-200 lg:sticky lg:top-[68px] lg:h-[calc(100vh-68px)] lg:translate-x-0 ${
            mobileNavigationOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } ${sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[258px]'}`}
        >
          <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5" aria-label="Admin workspace navigation">
            {visibleNavigationGroups.map((group) => (
              <section key={group.label}>
                {!sidebarCollapsed && (
                  <h2 className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-[#a1a69d]">
                    {group.label}
                  </h2>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      title={sidebarCollapsed ? item.label : undefined}
                      onClick={() => setMobileNavigationOpen(false)}
                      className={({ isActive }) => `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-all duration-150 ${
                        isActive
                          ? 'bg-[#fff0e5] font-semibold text-[#a63e08] shadow-[inset_2px_0_0_#fc8019]'
                          : 'font-medium text-[#687168] hover:bg-[#f7f7f3] hover:text-[#27352b]'
                      } ${sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''}`}
                    >
                      <item.icon size={17} strokeWidth={1.8} className="shrink-0" />
                      <span className={sidebarCollapsed ? 'lg:hidden' : ''}>{item.label}</span>
                      {page?.to === item.to && !sidebarCollapsed && <ChevronRight size={14} className="ml-auto opacity-45" />}
                    </NavLink>
                  ))}
                </div>
              </section>
            ))}
          </nav>

          <div className={`border-t border-[#eeeee8] p-3 ${sidebarCollapsed ? 'lg:px-2' : ''}`}>
            <div className={`rounded-xl bg-[#f8f8f8] p-3 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#465447]">
                <span className="h-2 w-2 rounded-full bg-[#6e9870]" />
                Administration workspace
              </div>
              <p className="mt-1 text-[11px] leading-5 text-[#858d82]">Menu, kitchen, delivery and business operations.</p>
            </div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              className="mt-2 hidden w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#818980] transition hover:bg-[#f5f5f0] lg:flex"
            >
              <ChevronDown size={14} className={sidebarCollapsed ? '-rotate-90' : 'rotate-90'} />
              {sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
            </button>
          </div>
        </aside>

        <main id="admin-main" tabIndex={-1} className="min-w-0 flex-1 px-4 py-5 sm:px-6 sm:py-7 xl:px-9">
          <div className="mx-auto w-full max-w-[1600px]">
            {page && (
              <div className="mb-5 hidden items-center gap-2 text-xs text-[#92998f] md:flex">
                <span>Store operations</span>
                <ChevronRight size={13} />
                <span className="font-semibold text-[#586458]">{page.label}</span>
              </div>
            )}
            <Outlet />
          </div>
        </main>
      </div>

      <AnimatePresence>
        {commandOpen && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-start justify-center bg-[#242424]/35 px-3 pt-[12vh] backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setCommandOpen(false);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Admin command and record search"
              onKeyDown={handleCommandDialogKeyDown}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              className="w-full max-w-[620px] overflow-hidden rounded-2xl border border-[#e8e8df] bg-white shadow-[0_28px_80px_rgba(23,37,29,0.22)]"
            >
              <div className="flex items-center gap-3 border-b border-[#eeeeea] px-4">
                <Search size={18} className="text-[#829083]" />
                <input
                  ref={commandInputRef}
                  autoFocus
                  aria-label="Search admin workspaces and records"
                  value={commandQuery}
                  onChange={(event) => { setCommandQuery(event.target.value); setCommandIndex(0); }}
                  onKeyDown={handleCommandKeyDown}
                  placeholder="Search products, orders, customers or workspaces..."
                  className="h-14 min-w-0 flex-1 border-0 bg-transparent text-sm text-[#29352b] outline-none placeholder:text-[#a0a69d] focus:ring-0"
                />
                <button type="button" onClick={() => setCommandOpen(false)} className="rounded-md border border-[#e8e8e1] px-2 py-1 text-[10px] font-semibold text-[#7d857a] hover:bg-[#f7f7f3]">ESC</button>
              </div>
              <div className="max-h-[min(55vh,480px)] overflow-y-auto p-2">
                {recordSearchLoading && <div className="flex items-center gap-2 px-3 py-2 text-xs text-[#7e887c]" role="status"><Loader2 size={14} className="animate-spin" /> Searching authorized records…</div>}
                {commands.length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <Command size={24} className="mx-auto mb-3 text-[#b6bcb2]" />
                    <p className="text-sm font-semibold text-[#465047]">No matching commands</p>
                    <p className="mt-1 text-xs text-[#92998f]">{recordSearchMessage || 'Try an order number, product name, SKU, barcode, customer or workspace.'}</p>
                  </div>
                ) : (
                  <>
                    <p className="px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#a2a79e]">{commandQuery.trim().length >= 2 ? 'Matching workspaces & records' : 'Workspace commands'}</p>
                    {commands.map((item, index) => (
                      <button
                        key={`${item.group}-${item.label}-${item.to}`}
                        type="button"
                        onMouseEnter={() => setCommandIndex(index)}
                        onClick={() => runCommand(item.to)}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${commandIndex === index ? 'bg-[#eff5ee]' : 'hover:bg-[#f8f8f5]'}`}
                      >
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${commandIndex === index ? 'bg-white text-[#3f754b]' : 'bg-[#f3f4ef] text-[#788477]'}`}>
                          <item.icon size={17} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-[#354237]">{item.label}</span>
                          <span className="mt-0.5 block truncate text-xs text-[#92998f]">{item.description}</span>
                        </span>
                        <span className="text-[10px] font-medium text-[#a0a69d]">{item.group}</span>
                        <ChevronRight size={15} className="text-[#aeb5aa]" />
                      </button>
                    ))}
                  </>
                )}
                {recordSearchMessage && commands.length > 0 && <p className="px-3 pb-2 text-xs text-[#92998f]" role="status">{recordSearchMessage}</p>}
              </div>
              <div className="flex items-center justify-between border-t border-[#eeeeea] bg-[#fbfbf9] px-4 py-2.5 text-[10px] text-[#92998f]">
                <span><kbd className="rounded border border-[#e5e5dc] bg-white px-1.5 py-0.5">↑</kbd> <kbd className="rounded border border-[#e5e5dc] bg-white px-1.5 py-0.5">↓</kbd> to navigate</span>
                <span><kbd className="rounded border border-[#e5e5dc] bg-white px-1.5 py-0.5">Enter</kbd> to open</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
