import { Link } from 'react-router-dom';
import InstallStoreApp from '@/components/InstallStoreApp';
import { useEffect, useState } from 'react';
import { User, Package, Heart, MapPin, Tag, Bell, Headphones, LogOut, ChevronRight, CheckCheck, BellOff } from 'lucide-react';
import { useStore } from '@/store/StoreContext';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';

type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
  order_id: string | null;
};

export default function Account() {
  const { userId, authReady, showToast } = useStore();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [profile, setProfile] = useState<{ name: string; email: string }>({ name: '', email: '' });
  const [profileError, setProfileError] = useState('');
  const [notificationError, setNotificationError] = useState('');

  useEffect(() => {
    if (!authReady || !userId) return;
    let active = true;
    const loadAccount = async () => {
      const [{ data: userResult, error: profileLoadError }, { data, error: notificationsLoadError }] = await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      if (!active) return;

      if (profileLoadError) {
        console.error('Could not load the customer profile', profileLoadError);
        setProfileError('Your profile details could not be loaded.');
      } else {
        const user = userResult.user;
        const metadataName = user?.user_metadata?.full_name;
        setProfile({
          name: typeof metadataName === 'string' ? metadataName : '',
          email: user?.email || '',
        });
        setProfileError('');
      }

      if (notificationsLoadError) {
        console.error('Could not load customer notifications', notificationsLoadError);
        setNotificationError('Notifications could not be loaded. Please try again later.');
      } else {
        setNotifications(data || []);
        setUnreadCount((data || []).filter((notification) => !notification.is_read).length);
        setNotificationError('');
      }
    };

    void loadAccount().catch((cause: unknown) => {
      if (!active) return;
      console.error('Could not load the customer account', cause);
      setNotificationError('Account details could not be loaded. Please refresh and try again.');
    });
    return () => { active = false; };
  }, [authReady, userId]);

  const markAllRead = async () => {
    if (!userId) return;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);
    if (error) {
      console.error('Could not mark customer notifications as read', error);
      setNotificationError('Notifications could not be updated. Please try again.');
      showToast('Notifications could not be updated.', 'error');
      return;
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    setNotificationError('');
    showToast('All notifications marked as read');
  };

  const markRead = async (id: string) => {
    if (!userId) return;
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', id)
      .eq('user_id', userId);
    if (error) {
      console.error('Could not mark customer notification as read', error);
      setNotificationError('This notification could not be updated. Please try again.');
      showToast('Notification could not be updated.', 'error');
      return;
    }
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
    setNotificationError('');
  };

  const menuItems = [
    { icon: Package, label: 'My Orders', to: '/orders' },
    { icon: Heart, label: 'Wishlist', to: '/wishlist' },
    { icon: MapPin, label: 'Saved Addresses', to: '/addresses' },
    { icon: Tag, label: 'Coupons', to: '/offers' },
    { icon: Bell, label: 'Notifications', action: () => setShowNotifications(true), badge: unreadCount },
    { icon: Headphones, label: 'Help & Support', to: '/help' },
  ];

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error('Could not sign out the customer', error);
      showToast('You could not be signed out. Please try again.', 'error');
      return;
    }
    showToast('Logged out successfully', 'info');
    navigate('/');
  };

  if (!authReady) {
    return (
      <div className="ds-page mx-auto max-w-3xl px-4 py-16 text-center" role="status">
        <p className="text-sm text-gray-600">Loading your account…</p>
      </div>
    );
  }

  return (
    <div className="ds-page mx-auto max-w-3xl px-4 py-7">
      <p className="ds-eyebrow mb-2">Your Cake n Gifts</p>
      <h1 className="ds-page-heading mb-6">My Account</h1>
      {profileError && (
        <p role="alert" className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{profileError}</p>
      )}

      {/* Profile card */}
      <div className="mb-6 overflow-hidden rounded-3xl bg-brand-forest p-6 text-white shadow-brand-md sm:p-8">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/20 backdrop-blur-sm">
            <User className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-xl font-bold">{userId ? `Welcome${profile.name ? `, ${profile.name}` : ''}!` : 'Guest User'}</h2>
            <p className="text-sm text-green-50">{userId ? profile.email || 'Manage your account and orders' : 'Login to sync your orders & wishlist'}</p>
          </div>
        </div>
      </div>

      <InstallStoreApp/>
      {/* Menu */}
      <div className="overflow-hidden rounded-2xl surface">
        {menuItems.map((item, i) => {
          const Icon = item.icon;
          const content = (
            <>
              <Icon className="h-5 w-5 text-green-600" />
              <span className="flex-1 text-sm font-medium text-gray-800">{item.label}</span>
              {item.badge && item.badge > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs font-bold text-white">
                  {item.badge}
                </span>
              )}
              <ChevronRight className="h-4 w-4 text-gray-400" />
            </>
          );

          return item.action ? (
            <button
              key={item.label}
              onClick={item.action}
              className={`flex w-full items-center gap-3 px-5 py-4 hover:bg-gray-50 transition ${
                i !== menuItems.length - 1 ? 'border-b border-gray-50' : ''
              }`}
            >
              {content}
            </button>
          ) : (
            <Link
              key={item.label}
              to={item.to}
              className={`flex items-center gap-3 px-5 py-4 hover:bg-gray-50 transition ${
                i !== menuItems.length - 1 ? 'border-b border-gray-50' : ''
              }`}
            >
              {content}
            </Link>
          );
        })}
      </div>

      {userId && (
        <button
          onClick={handleLogout}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-red-100 bg-white py-4 text-sm font-semibold text-red-600 transition hover:bg-red-50"
        >
          <LogOut className="h-5 w-5" /> Logout
        </button>
      )}

      {!userId && (
        <Link
          to="/login"
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-green py-4 text-sm font-semibold text-white hover:bg-orange-800"
        >
          Login / Sign Up
        </Link>
      )}

      {/* Notification Center Modal */}
      {showNotifications && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40" onClick={() => setShowNotifications(false)}>
          <div className="w-full max-w-md max-h-[80vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white px-5 py-4">
              <h2 className="text-lg font-bold text-gray-900">Notifications</h2>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button onClick={markAllRead} className="flex items-center gap-1 text-xs font-semibold text-green-600 hover:text-green-700">
                    <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                  </button>
                )}
                <button onClick={() => setShowNotifications(false)} className="rounded-lg p-1 hover:bg-gray-100">
                  <ChevronRight className="h-5 w-5 rotate-90 text-gray-500" />
                </button>
              </div>
            </div>

            <div className="p-4 space-y-2">
              {notificationError && (
                <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{notificationError}</p>
              )}
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-center">
                  <BellOff className="h-10 w-10 text-gray-300" />
                  <p className="mt-3 text-sm text-gray-400">No notifications yet</p>
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.is_read) markRead(n.id);
                      if (n.order_id) {
                        setShowNotifications(false);
                        navigate(`/orders/${n.order_id}`);
                      }
                    }}
                    className={`rounded-xl p-4 transition cursor-pointer ${
                      n.is_read ? 'bg-gray-50' : 'bg-green-50 hover:bg-green-100'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className={`mt-0.5 h-2 w-2 rounded-full shrink-0 ${n.is_read ? 'bg-gray-300' : 'bg-green-500'}`} />
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-gray-900">{n.title}</p>
                        <p className="mt-0.5 text-xs text-gray-600">{n.message}</p>
                        <p className="mt-1 text-xs text-gray-400">
                          {new Date(n.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
