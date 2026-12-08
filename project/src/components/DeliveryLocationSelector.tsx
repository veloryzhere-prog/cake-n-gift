import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Loader2, MapPin, Navigation, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import type { Address } from '@/lib/types';
import {
  DELIVERY_LOCATION_CHANGE_EVENT,
  getDeliveryCoordinates,
  getDistanceKm,
  parseDeliveryCoordinates,
  PENDING_DELIVERY_COORDINATES_KEY,
  DELIVERY_LOCATION_LABEL_KEY,
  persistDeliverySelection,
  SELECTED_DELIVERY_ADDRESS_KEY,
} from '@/lib/checkoutAddress';

function readStorage(key: string) {
  try {
    return localStorage.getItem(key) || '';
  } catch (error) {
    console.error('Could not read the saved delivery location', error);
    return '';
  }
}

export default function DeliveryLocationSelector({ className = '' }: { className?: string }) {
  const { userId } = useStore();
  const [open, setOpen] = useState(false);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState(() => readStorage(SELECTED_DELIVERY_ADDRESS_KEY));
  const [locationLabel, setLocationLabel] = useState(() => readStorage(DELIVERY_LOCATION_LABEL_KEY));
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [error, setError] = useState('');
  const [addressLoadError, setAddressLoadError] = useState('');

  useEffect(() => {
    if (!open || !userId) {
      setAddresses([]);
      return;
    }

    let active = true;
    setLoadingAddresses(true);
    setAddressLoadError('');
    const loadAddresses = async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('addresses')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });
        if (!active) return;
        if (queryError) {
          console.error('Could not load saved delivery addresses', queryError);
          setAddressLoadError('Saved addresses could not be loaded.');
        } else {
          setAddresses((data || []) as Address[]);
        }
      } catch (cause) {
        if (!active) return;
        console.error('Could not load saved delivery addresses', cause);
        setAddressLoadError('Saved addresses could not be loaded.');
      } finally {
        if (active) setLoadingAddresses(false);
      }
    };
    void loadAddresses();

    return () => { active = false; };
  }, [open, userId]);

  useEffect(() => {
    const refreshSelection = () => {
      const nextAddressId = readStorage(SELECTED_DELIVERY_ADDRESS_KEY);
      setSelectedAddressId(nextAddressId);
      const savedLabel = readStorage(DELIVERY_LOCATION_LABEL_KEY);
      if (savedLabel) {
        setLocationLabel(savedLabel);
        return;
      }
      setLocationLabel(
        parseDeliveryCoordinatesFromStorage() ? 'Current location' : '',
      );
    };
    window.addEventListener(DELIVERY_LOCATION_CHANGE_EVENT, refreshSelection);
    return () => window.removeEventListener(DELIVERY_LOCATION_CHANGE_EVENT, refreshSelection);
  }, []);

  const validateDeliveryCoordinates = async (coordinates: { latitude: number; longitude: number }) => {
    const { data: store, error: storeError } = await supabase
      .from('store_settings')
      .select('store_lat,store_lng,delivery_radius_km')
      .eq('id', 1)
      .maybeSingle();

    if (storeError || !store || store.store_lat == null || store.store_lng == null) {
      console.error('Could not verify the store service area', storeError);
      setError('The delivery area could not be checked. Please try again later.');
      return false;
    }

    const storeCoordinates = getDeliveryCoordinates({
      latitude: Number(store.store_lat),
      longitude: Number(store.store_lng),
    });
    const radius = Number(store.delivery_radius_km);
    if (!storeCoordinates || !Number.isFinite(radius) || radius <= 0) {
      console.error('Store location or delivery radius is invalid');
      setError('The store delivery area is not configured correctly.');
      return false;
    }

    const distance = getDistanceKm(storeCoordinates, coordinates);
    if (distance > radius) {
      setError(`This location is ${distance.toFixed(1)} km away. Delivery is available within ${radius.toFixed(1)} km.`);
      return false;
    }
    return true;
  };

  const chooseAddress = async (address: Address) => {
    const coordinates = getDeliveryCoordinates(address);
    if (!coordinates) {
      setError('This address has no saved map location. Add it again with location access enabled.');
      return;
    }

    setCheckingLocation(true);
    setError('');
    try {
      if (!await validateDeliveryCoordinates(coordinates)) return;
      const label = [address.address, address.city].filter(Boolean).join(', ');
      const saved = persistDeliverySelection({ addressId: address.id, label });
      if (!saved) {
        setError('This browser could not save your selected address. Check browser storage and try again.');
        return;
      }
      setSelectedAddressId(address.id);
      setLocationLabel(label);
      setOpen(false);
    } catch (cause) {
      console.error('Could not select the saved delivery address', cause);
      setError('The selected address could not be verified. Please try again.');
    } finally {
      setCheckingLocation(false);
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError('Location access is not supported by this browser.');
      return;
    }

    setCheckingLocation(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const coordinates = getDeliveryCoordinates({
          latitude: coords.latitude,
          longitude: coords.longitude,
        });
        if (!coordinates) {
          setError('Your browser returned an invalid location. Try again.');
          setCheckingLocation(false);
          return;
        }

        try {
          if (!await validateDeliveryCoordinates(coordinates)) return;
          const label = 'Current location · in delivery area';
          const saved = persistDeliverySelection({ coordinates, label });
          if (!saved) {
            setError('This browser could not save your selected location. Check browser storage and try again.');
            return;
          }
          setSelectedAddressId('');
          setLocationLabel(label);
          setOpen(false);
        } catch (cause) {
          console.error('Could not verify the current delivery location', cause);
          setError('The delivery area could not be checked. Please try again.');
        } finally {
          setCheckingLocation(false);
        }
      },
      (cause) => {
        console.error('Geolocation request failed', cause);
        setError('Location access was denied or unavailable. You can choose a saved address instead.');
        setCheckingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setError(''); }}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`flex min-w-0 items-center gap-2 rounded-xl text-left text-gray-700 transition hover:bg-green-50 ${className}`}
      >
        <MapPin className="h-4 w-4 shrink-0 text-green-700" />
        <span className="min-w-0">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-gray-500">Deliver to</span>
          <span className="block max-w-[190px] truncate text-xs font-bold">{locationLabel || 'Choose a location'}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-gray-500" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            role="presentation"
            onClick={() => setOpen(false)}
          >
            <motion.section
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="delivery-location-title"
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}
              className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
            >
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-green-700">Delivery address</p>
                  <h2 id="delivery-location-title" className="mt-1 text-xl font-extrabold text-slate-950">Where should we deliver?</h2>
                  <p className="mt-1 text-sm text-slate-600">We’ll check your location against the store’s delivery area.</p>
                </div>
                <button type="button" aria-label="Close location selector" onClick={() => setOpen(false)} className="rounded-full p-2 text-gray-500 hover:bg-gray-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <button
                type="button"
                onClick={useCurrentLocation}
                disabled={checkingLocation}
                className="flex w-full items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-4 text-left transition hover:bg-green-100 disabled:opacity-60"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-green-700 shadow-sm">
                  {checkingLocation ? <Loader2 className="h-5 w-5 animate-spin" /> : <Navigation className="h-5 w-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-green-900">{checkingLocation ? 'Checking delivery availability…' : 'Use my current location'}</span>
                  <span className="mt-0.5 block text-xs text-green-800">Location is checked before it is selected.</span>
                </span>
              </button>

              {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}

              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Saved addresses</h3>
                  <Link to={userId ? '/addresses' : '/login'} onClick={() => setOpen(false)} className="text-xs font-semibold text-green-700 hover:underline">
                    {userId ? 'Manage' : 'Sign in'}
                  </Link>
                </div>
                {addressLoadError ? (
                  <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">{addressLoadError}</p>
                ) : loadingAddresses ? (
                  <div className="flex items-center gap-2 py-4 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading saved addresses…</div>
                ) : addresses.length === 0 ? (
                  <p className="rounded-xl bg-gray-50 px-3 py-3 text-sm text-gray-600">No saved addresses yet. Add one at checkout or in your account.</p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto">
                    {addresses.map((address) => (
                      <button
                        key={address.id}
                        type="button"
                        disabled={checkingLocation}
                        onClick={() => void chooseAddress(address)}
                        className="flex w-full items-center gap-3 rounded-xl border border-gray-200 p-3 text-left transition hover:border-green-300 hover:bg-green-50 disabled:opacity-60"
                      >
                        <MapPin className="h-4 w-4 shrink-0 text-green-700" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-slate-900">{address.label || 'Address'} · {address.name}</span>
                          <span className="block truncate text-xs text-gray-600">{address.address}, {address.city}</span>
                        </span>
                        {selectedAddressId === address.id && <Check className="h-4 w-4 shrink-0 text-green-700" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <p className="mt-4 text-xs leading-5 text-gray-500">
                Selecting a location checks delivery availability only. A complete address and contact number are still required at checkout.
              </p>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function parseDeliveryCoordinatesFromStorage() {
  try {
    const raw = localStorage.getItem(PENDING_DELIVERY_COORDINATES_KEY);
    return raw ? parseDeliveryCoordinates(JSON.parse(raw)) : null;
  } catch (error) {
    console.error('Could not read the pending delivery coordinates', error);
    return null;
  }
}
