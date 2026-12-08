import CustomCake from '@/pages/CustomCake';
import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { StoreProvider } from '@/store/StoreContext';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import CartDrawer from '@/components/CartDrawer';
import BrandFavicon from '@/components/BrandFavicon';
import StorefrontMarketing from '@/components/StorefrontMarketing';
import ToastContainer from '@/components/ToastContainer';
import LoadingScreen from '@/components/LoadingScreen';
import { CookieConsent } from '@/components/CookieConsent';
import ProtectedRoute from '@/components/ProtectedRoute';
import PermissionGate from '@/components/PermissionGate';

const Home = lazy(() => import('@/pages/Home'));
const Products = lazy(() => import('@/pages/Products'));
const ProductDetail = lazy(() => import('@/pages/ProductDetail'));
const Category = lazy(() => import('@/pages/Category'));
const Offers = lazy(() => import('@/pages/Offers'));
const SearchPage = lazy(() => import('@/pages/SearchPage'));
const Checkout = lazy(() => import('@/pages/Checkout'));
const OrderSuccess = lazy(() => import('@/pages/OrderSuccess'));
const Orders = lazy(() => import('@/pages/Orders'));
const OrderTracking = lazy(() => import('@/pages/OrderTracking'));
const Wishlist = lazy(() => import('@/pages/Wishlist'));
const Account = lazy(() => import('@/pages/Account'));
const Addresses = lazy(() => import('@/pages/Addresses'));
const Auth = lazy(() => import('@/pages/Auth'));
const AuthCallback = lazy(() => import('@/pages/AuthCallback'));
const PasswordReset = lazy(() => import('@/pages/PasswordReset'));
const Help = lazy(() => import('@/pages/Help'));
const Contact = lazy(() => import('@/pages/Contact'));
const Privacy = lazy(() => import('@/pages/Privacy'));
const Terms = lazy(() => import('@/pages/Terms'));
const About = lazy(() => import('@/pages/About'));
const Credits = lazy(() => import('@/pages/Credits'));
const RefundPolicy = lazy(() => import('@/pages/RefundPolicy'));
const DeliveryPolicy = lazy(() => import('@/pages/DeliveryPolicy'));
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('@/pages/admin/AdminDashboard'));
const AdminHomepageBuilder = lazy(() => import('@/pages/admin/AdminHomepageBuilder'));
const AdminWebsiteBuilder = lazy(() => import('@/pages/admin/AdminWebsiteBuilder'));
const AdminMediaLibrary = lazy(() => import('@/pages/admin/AdminMediaLibrary'));
const AdminOrders = lazy(() => import('@/pages/admin/AdminOrders'));
const AdminPOS = lazy(() => import('@/pages/admin/AdminPOS'));
const AdminProducts = lazy(() => import('@/pages/admin/AdminProducts'));
const AdminCategories = lazy(() => import('@/pages/admin/AdminCategories'));
const AdminCollections = lazy(() => import('@/pages/admin/AdminCollections'));
const CollectionPage = lazy(() => import('@/pages/Collection'));
const AdminInventory = lazy(() => import('@/pages/admin/AdminInventory'));
const AdminCustomers = lazy(() => import('@/pages/admin/AdminCustomers'));
const AdminPurchasing = lazy(() => import('@/pages/admin/AdminPurchasing'));
const AdminOffers = lazy(() => import('@/pages/admin/AdminOffers'));
const AdminMarketing = lazy(() => import('@/pages/admin/AdminMarketing'));
const AdminCoupons = lazy(() => import('@/pages/admin/AdminCoupons'));
const AdminDelivery = lazy(() => import('@/pages/admin/AdminDelivery'));
const AdminReviews = lazy(() => import('@/pages/admin/AdminReviews'));
const AdminAnalytics = lazy(() => import('@/pages/admin/AdminAnalytics'));
const AdminSettings = lazy(() => import('@/pages/admin/AdminSettings'));
const AdminStaff = lazy(() => import('@/pages/admin/AdminStaff'));
const AdminAccess = lazy(() => import('@/pages/admin/AdminAccess'));
const AdminApprovals = lazy(() => import('@/pages/admin/AdminApprovals'));
const AdminLogin = lazy(() => import('@/pages/admin/AdminLogin'));
const DeliveryLayout = lazy(() => import('@/pages/delivery/DeliveryLayout'));
const DeliveryDashboard = lazy(() => import('@/pages/delivery/DeliveryDashboard'));
const DeliveryProfile = lazy(() => import('@/pages/delivery/DeliveryProfile'));
const DeliveryLogin = lazy(() => import('@/pages/delivery/DeliveryLogin'));
const DeveloperLayout = lazy(() => import('@/pages/developer/DeveloperLayout'));
const DeveloperAccess = lazy(() => import('@/pages/developer/DeveloperAccess'));
const DeveloperDashboard = lazy(() => import('@/pages/developer/DeveloperDashboard'));
const FeatureManager = lazy(() => import('@/pages/developer/FeatureManager'));
const SystemHealth = lazy(() => import('@/pages/developer/SystemHealth'));
const DeveloperSettings = lazy(() => import('@/pages/developer/DeveloperSettings'));
const DeveloperDocs = lazy(() => import('@/pages/developer/DeveloperDocs'));
const AuditLog = lazy(() => import('@/pages/developer/AuditLog'));
const ContentManager = lazy(() => import('@/pages/developer/ContentManager'));
const FeatureRoadmap = lazy(() => import('@/pages/developer/FeatureRoadmap'));
const DeveloperOrders = lazy(() => import('@/pages/developer/DeveloperOrders'));
const DeveloperAnalytics = lazy(() => import('@/pages/developer/DeveloperAnalytics'));
const MediaManager = lazy(() => import('@/pages/developer/MediaManager'));

function StoreLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const isStudioPreview = pathname === '/studio-preview';
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <StorefrontMarketing />
      <main className="storefront-main flex-1">{children}</main>
      <Footer />
      {!isStudioPreview && <CartDrawer />}
      {!isStudioPreview && <ToastContainer />}
      {!isStudioPreview && <CookieConsent />}
    </div>
  );
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      >
        <Suspense fallback={<div className="grid min-h-[50vh] place-items-center" role="status">Loading page…</div>}>
        <Routes location={location}>
        {/* Storefront */}
        <Route path="/studio-preview" element={<StoreLayout><Home /></StoreLayout>} />
        <Route path="/" element={<StoreLayout><Home /></StoreLayout>} />
        <Route path="/custom-cake" element={<StoreLayout><CustomCake /></StoreLayout>} />
        <Route path="/products" element={<StoreLayout><Products /></StoreLayout>} />
        <Route path="/products/:id" element={<StoreLayout><ProductDetail /></StoreLayout>} />
        <Route path="/category/:slug" element={<StoreLayout><Category /></StoreLayout>} />
        <Route path="/collections/:slug" element={<StoreLayout><CollectionPage /></StoreLayout>} />
        <Route path="/offers" element={<StoreLayout><Offers /></StoreLayout>} />
        <Route path="/search" element={<StoreLayout><SearchPage /></StoreLayout>} />
        <Route path="/checkout" element={<StoreLayout><Checkout /></StoreLayout>} />
        <Route path="/order-success" element={<StoreLayout><OrderSuccess /></StoreLayout>} />
        <Route path="/orders" element={<StoreLayout><Orders /></StoreLayout>} />
        <Route path="/orders/:id" element={<StoreLayout><OrderTracking /></StoreLayout>} />
        <Route path="/wishlist" element={<StoreLayout><Wishlist /></StoreLayout>} />
        <Route path="/account" element={<StoreLayout><Account /></StoreLayout>} />
        <Route path="/addresses" element={<StoreLayout><Addresses /></StoreLayout>} />
        <Route path="/login" element={<StoreLayout><Auth mode="login" /></StoreLayout>} />
        <Route path="/signup" element={<StoreLayout><Auth mode="signup" /></StoreLayout>} />
        <Route path="/auth/callback" element={<StoreLayout><AuthCallback /></StoreLayout>} />
        <Route path="/reset-password" element={<StoreLayout><PasswordReset /></StoreLayout>} />
        <Route path="/help" element={<StoreLayout><Help /></StoreLayout>} />
        <Route path="/contact" element={<StoreLayout><Contact /></StoreLayout>} />
        <Route path="/privacy" element={<StoreLayout><Privacy /></StoreLayout>} />
        <Route path="/terms" element={<StoreLayout><Terms /></StoreLayout>} />
        <Route path="/about" element={<StoreLayout><About /></StoreLayout>} />
        <Route path="/refund-policy" element={<StoreLayout><RefundPolicy /></StoreLayout>} />
        <Route path="/delivery-policy" element={<StoreLayout><DeliveryPolicy /></StoreLayout>} />
        <Route path="/credits" element={<Credits />} />

        {/* Admin: database-backed RBAC is the authoritative route gate. */}
        <Route path="/admin" element={<ProtectedRoute requiredPermission="admin.access" loginPath="/admin/login" />}>
          <Route element={<AdminLayout />}>
            <Route index element={<PermissionGate permission="dashboard.read"><AdminDashboard /></PermissionGate>} />
            <Route path="orders" element={<PermissionGate permission="orders.read"><AdminOrders /></PermissionGate>} />
            <Route path="pos" element={<PermissionGate permission="pos.use"><AdminPOS /></PermissionGate>} />
            <Route path="products" element={<PermissionGate permission="catalogue.read"><AdminProducts /></PermissionGate>} />
            <Route path="categories" element={<PermissionGate permission="categories.read"><AdminCategories /></PermissionGate>} />
            <Route path="collections" element={<PermissionGate permission="catalogue.read"><AdminCollections /></PermissionGate>} />
            <Route path="inventory" element={<PermissionGate permission="inventory.read"><AdminInventory /></PermissionGate>} />
            <Route path="purchasing" element={<PermissionGate permission="procurement.read"><AdminPurchasing /></PermissionGate>} />
            <Route path="customers" element={<PermissionGate permission="customers.read"><AdminCustomers /></PermissionGate>} />
            <Route path="offers" element={<PermissionGate permission="offers.read"><AdminOffers /></PermissionGate>} />
            <Route path="marketing" element={<PermissionGate permission="marketing.read"><AdminMarketing /></PermissionGate>} />
            <Route path="coupons" element={<PermissionGate permission="coupons.read"><AdminCoupons /></PermissionGate>} />
            <Route path="delivery" element={<PermissionGate permission="fulfilment.read"><AdminDelivery /></PermissionGate>} />
            <Route path="reviews" element={<PermissionGate permission="reviews.read"><AdminReviews /></PermissionGate>} />
            <Route path="analytics" element={<PermissionGate permission="analytics.read"><AdminAnalytics /></PermissionGate>} />
            <Route path="staff" element={<PermissionGate permission="staff.read"><AdminStaff /></PermissionGate>} />
            <Route path="access" element={<PermissionGate permission="staff.permissions.manage"><AdminAccess /></PermissionGate>} />
            <Route path="approvals" element={<PermissionGate anyPermission={["system.approvals.review", "system.approvals.request"]}><AdminApprovals /></PermissionGate>} />
            <Route path="settings" element={<PermissionGate permission="system.settings.read"><AdminSettings /></PermissionGate>} />
            <Route path="homepage" element={<PermissionGate permission="homepage.read"><AdminHomepageBuilder /></PermissionGate>} />
            <Route path="website-builder" element={<PermissionGate permission="homepage.read"><AdminWebsiteBuilder /></PermissionGate>} />
            <Route path="media" element={<PermissionGate permission="media.read"><AdminMediaLibrary /></PermissionGate>} />
          </Route>
        </Route>

        {/* Admin Login */}
        <Route path="/admin/login" element={<AdminLogin />} />

        {/* Delivery */}
        <Route path="/delivery/login" element={<DeliveryLogin />} />
        <Route path="/delivery" element={<ProtectedRoute requiredPermission="delivery.read_assigned" loginPath="/delivery/login" />}>
          <Route element={<DeliveryLayout />}>
            <Route index element={<DeliveryDashboard />} />
            <Route path="orders" element={<DeliveryDashboard />} />
            <Route path="profile" element={<DeliveryProfile />} />
          </Route>
        </Route>

        {/* Developer Control Center */}
        <Route path="/developer/login" element={<DeveloperAccess />} />
        <Route path="/developer" element={<ProtectedRoute requiredPermission="system.developer_tools.access" loginPath="/developer/login" />}>
          <Route element={<DeveloperLayout />}>
            <Route index element={<DeveloperDashboard />} />
            <Route path="homepage" element={<PermissionGate permission="homepage.read"><AdminHomepageBuilder /></PermissionGate>} />
            <Route path="website-builder" element={<PermissionGate permission="homepage.read"><AdminWebsiteBuilder /></PermissionGate>} />
            <Route path="features" element={<FeatureManager />} />
            <Route path="health" element={<SystemHealth />} />
            <Route path="settings" element={<DeveloperSettings />} />
            <Route path="docs" element={<DeveloperDocs />} />
            <Route path="audit" element={<AuditLog />} />
            <Route path="content" element={<ContentManager />} />
            <Route path="roadmap" element={<FeatureRoadmap />} />
            <Route path="orders" element={<DeveloperOrders />} />
            <Route path="analytics" element={<DeveloperAnalytics />} />
            <Route path="media" element={<MediaManager />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="inventory" element={<AdminInventory />} />
            <Route path="customers" element={<AdminCustomers />} />
            <Route path="delivery" element={<AdminDelivery />} />
            <Route path="credits" element={<Credits />} />
          </Route>
        </Route>
        </Routes>
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <LoadingScreen />
        <BrandFavicon />
        <BrowserRouter>
          <AnimatedRoutes />
        </BrowserRouter>
      </StoreProvider>
    </MotionConfig>
  );
}

export default App;
