import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Plus, Trash2, Home, Briefcase, MapPin as Pin, Navigation, Pencil, Phone } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import type { Address } from '@/lib/types';
import {
  DELIVERY_LOCATION_CHANGE_EVENT,
  DELIVERY_LOCATION_LABEL_KEY,
  persistDeliverySelection,
  SELECTED_DELIVERY_ADDRESS_KEY,
} from '@/lib/checkoutAddress';

export default function Addresses() {
  const { userId, authReady, showToast } = useStore();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [locating, setLocating] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ label: 'Home', name: '', phone: '', address: '', city: 'Bokaro Steel City', state: 'Jharkhand', pincode: '', landmark: '', latitude: null as number | null, longitude: null as number | null });

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    const { data, error } = await supabase.from('addresses').select('*').eq('user_id', userId);
    if (error) {
      console.error('Could not load saved addresses', error);
      setLoadError('Saved addresses could not be loaded. Please try again.');
      showToast('Saved addresses could not be loaded.', 'error');
    } else {
      setAddresses(data || []);
      setLoadError('');
    }
    setLoading(false);
  }, [showToast, userId]);

  useEffect(() => { void load(); }, [load]);

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported by your browser', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setForm((current) => ({ ...current, latitude: position.coords.latitude, longitude: position.coords.longitude }));
        setLocating(false);
        showToast('Location captured');
      },
      (error) => {
        console.error('Geolocation error', error);
        setLocating(false);
        showToast('Unable to get your location. Please enable location access.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const save = async () => {
    if (!userId) { showToast('Please login to save addresses', 'error'); return; }
    if (!form.name.trim() || !form.phone.trim() || !form.address.trim() || !form.pincode.trim()) {
      showToast('Name, phone, address, and pincode are required.', 'error');
      return;
    }
    if (form.latitude == null || form.longitude == null) {
      showToast('Please capture your location or enter coordinates', 'error');
      return;
    }
    if (editingAddressId) {
      const { data, error } = await supabase
        .from('addresses')
        .update({ ...form })
        .eq('id', editingAddressId)
        .eq('user_id', userId)
        .select()
        .single();
      if (error || !data) {
        console.error('Could not update saved address', error);
        showToast('Address could not be updated. Please try again.', 'error');
        return;
      }
      setAddresses((current) => current.map((address) => address.id === data.id ? data : address));
      try {
        if (localStorage.getItem(SELECTED_DELIVERY_ADDRESS_KEY) === data.id) {
          const label = [data.address, data.city].filter(Boolean).join(', ');
          if (!persistDeliverySelection({ addressId: data.id, label })) {
            showToast('Address updated, but the preferred location could not be refreshed.', 'error');
          }
        }
      } catch (storageError) {
        console.error('Could not refresh the preferred delivery location', storageError);
        showToast('Address updated, but the preferred location could not be refreshed.', 'error');
      }
      setEditingAddressId(null);
      setShowForm(false);
      setForm({ label: 'Home', name: '', phone: '', address: '', city: 'Bokaro Steel City', state: 'Jharkhand', pincode: '', landmark: '', latitude: null, longitude: null });
      showToast('Address updated');
      return;
    }
    const { error } = await supabase.from('addresses').insert({ ...form, user_id: userId });
    if (error) { showToast(error.message, 'error'); return; }
    setShowForm(false);
    setForm({ label: 'Home', name: '', phone: '', address: '', city: 'Bokaro Steel City', state: 'Jharkhand', pincode: '', landmark: '', latitude: null, longitude: null });
    showToast('Address saved');
    void load();
  };

  const del = async (id: string) => {
    if (!confirm('Delete this address?')) return;
    if (!userId) return;
    const { error } = await supabase.from('addresses').delete().eq('id', id).eq('user_id', userId);
    if (error) { showToast(error.message, 'error'); return; }
    setAddresses((current) => current.filter((address) => address.id !== id));
    try {
      if (localStorage.getItem(SELECTED_DELIVERY_ADDRESS_KEY) === id) {
        localStorage.removeItem(SELECTED_DELIVERY_ADDRESS_KEY);
        localStorage.removeItem(DELIVERY_LOCATION_LABEL_KEY);
        window.dispatchEvent(new Event(DELIVERY_LOCATION_CHANGE_EVENT));
      }
    } catch (storageError) {
      console.error('Could not clear the deleted preferred delivery address', storageError);
      showToast('Address deleted, but the preferred location could not be cleared.', 'error');
    }
    showToast('Address deleted');
  };

  const labelIcon = (label: string) => label === 'Work' ? Briefcase : label === 'Other' ? Pin : Home;
  const openNewAddressForm = () => {
    setEditingAddressId(null);
    setForm({ label: 'Home', name: '', phone: '', address: '', city: 'Bokaro Steel City', state: 'Jharkhand', pincode: '', landmark: '', latitude: null, longitude: null });
    setShowForm(true);
  };
  const openEditAddressForm = (address: Address) => {
    setEditingAddressId(address.id);
    setForm({
      label: address.label || 'Home',
      name: address.name,
      phone: address.phone,
      address: address.address,
      city: address.city || '',
      state: address.state || '',
      pincode: address.pincode || '',
      landmark: address.landmark || '',
      latitude: address.latitude ?? null,
      longitude: address.longitude ?? null,
    });
    setShowForm(true);
  };

  return (
    <div className="addresses-page ds-page mx-auto max-w-3xl px-4 py-7">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="ds-page-heading">Saved Addresses</h1>
        {authReady && userId && (
          <button onClick={openNewAddressForm} className="flex items-center gap-2 rounded-xl bg-brand-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-800">
            <Plus className="h-4 w-4" /> Add Address
          </button>
        )}
      </div>

      {!authReady ? (
        <div className="space-y-3" role="status">{Array.from({ length: 2 }).map((_, index) => <div key={index} className="h-24 animate-pulse rounded-2xl bg-gray-100" />)}</div>
      ) : !userId ? (
        <div className="rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
          <MapPin className="mx-auto h-12 w-12 text-gray-300" />
          <p className="mt-4 text-sm text-gray-500">Please login to manage addresses</p>
          <Link to="/login" state={{ from: '/addresses' }} className="mt-4 inline-block rounded-xl bg-brand-green px-5 py-2 text-sm font-semibold text-white">Login</Link>
        </div>
      ) : loading ? (
        <div className="space-y-3">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-gray-100" />)}</div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">
          <p>{loadError}</p>
          <button onClick={() => { setLoading(true); void load(); }} className="mt-3 font-semibold underline">Try again</button>
        </div>
      ) : addresses.length === 0 ? (
        <div className="rounded-2xl bg-white py-16 text-center ring-1 ring-gray-100">
          <MapPin className="mx-auto h-12 w-12 text-gray-300" />
          <p className="mt-4 text-sm text-gray-500">No saved addresses yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {addresses.map((a) => {
            const Icon = labelIcon(a.label);
            return (
              <div key={a.id} className="rounded-2xl surface p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50"><Icon className="h-5 w-5 text-green-600" /></div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-gray-900">{a.name}</span>
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{a.label}</span>
                    </div>
                    <p className="mt-1 text-sm text-gray-600">{a.address}</p>
                    <p className="text-sm text-gray-600">{a.city}, {a.state} - {a.pincode}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-500"><Phone className="h-3.5 w-3.5" /> {a.phone}</p>
                  </div>
                  <button
                    onClick={() => openEditAddressForm(a)}
                    aria-label={`Edit ${a.label} address`}
                    className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-green-700"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button onClick={() => del(a.id)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setShowForm(false)}>
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-4 text-lg font-bold text-gray-900">{editingAddressId ? 'Edit Address' : 'Add New Address'}</h2>
            <div className="space-y-3">
              <div className="flex gap-2">
                {['Home', 'Work', 'Other'].map((l) => (
                  <button key={l} onClick={() => setForm({ ...form, label: l })} className={`rounded-lg px-4 py-1.5 text-sm font-medium ${form.label === l ? 'bg-brand-green text-white' : 'bg-gray-100 text-gray-600'}`}>{l}</button>
                ))}
              </div>
              <input placeholder="Full Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Phone *" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Address *" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <div className="grid grid-cols-2 gap-3">
                <input placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
                <input placeholder="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              </div>
              <input placeholder="Pincode *" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <input placeholder="Landmark" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
              <button type="button" onClick={useCurrentLocation} disabled={locating} className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                <Navigation className="h-4 w-4" />
                {locating ? 'Capturing location…' : form.latitude != null ? 'Location captured' : 'Use current location'}
              </button>
              {form.latitude != null && (
                <p className="text-xs text-gray-500">Coordinates: {form.latitude.toFixed(5)}, {form.longitude?.toFixed(5)}</p>
              )}
            </div>
            <button onClick={save} className="mt-4 w-full rounded-xl bg-brand-green py-3 text-sm font-semibold text-white hover:bg-orange-800">{editingAddressId ? 'Update Address' : 'Save Address'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
