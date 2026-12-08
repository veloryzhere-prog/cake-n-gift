import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import { User, Phone, Truck, Star, Bike, Mail, Calendar } from 'lucide-react';

type StaffProfile = {
  full_name: string;
  email: string;
  phone: string | null;
  vehicle: string | null;
  role: string;
  created_at: string;
};

export default function DeliveryProfile() {
  const { userId } = useStore();
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ delivered: 0, earnings: 0 });

  useEffect(() => {
    if (!userId) return;
    (async () => {
      const { data } = await supabase
        .from('staff')
        .select('full_name, email, phone, vehicle, role, created_at')
        .eq('id', userId)
        .maybeSingle();
      setProfile(data || null);

      const { count } = await supabase
        .from('orders')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'Delivered');
      setStats({ delivered: count || 0, earnings: (count || 0) * 30 });
      setLoading(false);
    })();
  }, [userId]);

  if (loading) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold text-gray-900">Profile</h1>
        <div className="h-40 animate-pulse rounded-2xl bg-gray-100" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div>
        <h1 className="mb-6 text-2xl font-bold text-gray-900">Profile</h1>
        <div className="rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
          <p className="text-sm text-gray-400">Profile not found</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">My Profile</h1>

      <div className="max-w-md space-y-4">
        <div className="rounded-2xl bg-white p-6 ring-1 ring-gray-100 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-orange-100">
              <User className="h-8 w-8 text-orange-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900">{profile.full_name}</h2>
              <p className="text-sm text-gray-500">Delivery Partner at Cake n Gifts</p>
              <div className="mt-1 flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />
                <span className="text-sm font-medium text-gray-700">4.8 · {stats.delivered} deliveries</span>
              </div>
            </div>
          </div>

          <div className="mt-5 space-y-3 text-sm">
            <div className="flex items-center gap-2 text-gray-600">
              <Mail className="h-4 w-4 text-gray-400" /> {profile.email}
            </div>
            <div className="flex items-center gap-2 text-gray-600">
              <Phone className="h-4 w-4 text-gray-400" /> {profile.phone || 'Not provided'}
            </div>
            <div className="flex items-center gap-2 text-gray-600">
              {profile.vehicle ? <Bike className="h-4 w-4 text-gray-400" /> : <Truck className="h-4 w-4 text-gray-400" />}
              Vehicle: {profile.vehicle || 'Not assigned'}
            </div>
            <div className="flex items-center gap-2 text-gray-600">
              <Calendar className="h-4 w-4 text-gray-400" />
              Joined {new Date(profile.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-green-600">
              <Truck className="h-5 w-5" />
            </div>
            <div className="mt-3 text-2xl font-bold text-gray-900">{stats.delivered}</div>
            <div className="text-xs text-gray-500">Total Deliveries</div>
          </div>
          <div className="rounded-2xl bg-white p-5 ring-1 ring-gray-100 shadow-sm">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Star className="h-5 w-5" />
            </div>
            <div className="mt-3 text-2xl font-bold text-gray-900">₹{stats.earnings}</div>
            <div className="text-xs text-gray-500">Total Earnings</div>
          </div>
        </div>
      </div>
    </div>
  );
}
