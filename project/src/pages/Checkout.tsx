import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, ChevronLeft, MapPin, Banknote, Truck, Tag, Loader2, AlertCircle, Navigation } from 'lucide-react';
import { useStore } from '@/store/StoreContext';
import { supabase } from '@/lib/supabase';
import { formatPrice } from '@/lib/utils';
import { useDevSettings } from '@/lib/useStoreConfig';
import { clearIdempotencyKey, getIdempotencyKey } from '@/lib/idempotency';
import {
  getDeliveryCoordinates,
  getPendingDeliveryCoordinates,
  persistDeliverySelection,
  SELECTED_DELIVERY_ADDRESS_KEY,
} from '@/lib/checkoutAddress';
import type { Address } from '@/lib/types';

type DeliveryZoneQuote = { serviceable: boolean; zone_id: string; zone_name: string; delivery_fee: number; minimum_order_value: number; free_delivery_threshold: number | null; estimated_min_days: number; estimated_max_days: number };

export default function Checkout() {
  const { cart, cartSubtotal, clearCart, userId, authReady, showToast } = useStore();
  const { settings: devSettings, loading: devSettingsLoading, error: devSettingsError } = useDevSettings();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddr, setSelectedAddr] = useState<string | null>(null);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressReload, setAddressReload] = useState(0);
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [payment, setPayment] = useState('COD');
  const [coupon, setCoupon] = useState('');
  const [discount, setDiscount] = useState(0);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [appliedCouponId, setAppliedCouponId] = useState<string | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [locating, setLocating] = useState(false);
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [zoneQuote, setZoneQuote] = useState<DeliveryZoneQuote | null>(null);
  const [zoneAvailability, setZoneAvailability] = useState<'legacy' | 'loading' | 'serviceable' | 'minimum' | 'unavailable' | 'error'>('legacy');

  const deliveryFeeSetting = Number(devSettings?.delivery_fee ?? 0);
  const freeThresholdSetting = Number(devSettings?.free_delivery_threshold ?? 199);
  const minimumOrderValue = Number(devSettings?.min_order_value ?? 0);
  const codMinimum = Number(devSettings?.cod_min ?? 0);
  const codMaximum = Number(devSettings?.cod_max ?? 5000);
  const codEnabled = devSettings?.cod_enabled !== 'false';
  const storeAccepting = devSettings?.store_status === 'open';

  const [newAddr, setNewAddr] = useState(() => {
    const pendingCoordinates = getPendingDeliveryCoordinates();
    return {
      label: 'Home',
      name: '',
      phone: '',
      address: '',
      city: 'Jainamore',
      state: 'Jharkhand',
      pincode: '',
      landmark: '',
      latitude: pendingCoordinates?.latitude ?? null,
      longitude: pendingCoordinates?.longitude ?? null,
    };
  });

  useEffect(() => {
    if (cart.length === 0 && !placing) navigate('/products');
  }, [cart, navigate, placing]);

  useEffect(() => {
    let active = true;
    if (!authReady || !userId) {
      return () => { active = false; };
    }

    supabase
        .from('addresses')
        .select('*')
        .eq('user_id', userId)
        .then(({ data, error }) => {
          if (!active) return;
          if (error) {
            console.error('Could not load delivery addresses', error);
            setAddressError('Saved addresses could not be loaded. Please retry or add an address.');
            return;
          }
          setAddressError('');
          setAddresses(data || []);
          const pendingCoordinates = getPendingDeliveryCoordinates();
          if (pendingCoordinates) {
            setNewAddr((current) => ({ ...current, ...pendingCoordinates }));
            setSelectedAddr(null);
            setShowAddrForm(true);
            return;
          }

          let preferredAddressId = '';
          try {
            preferredAddressId = localStorage.getItem(SELECTED_DELIVERY_ADDRESS_KEY) || '';
          } catch (storageError) {
            console.error('Could not read the selected delivery address', storageError);
          }
          const preferredAddress = data?.find((address) => address.id === preferredAddressId) || data?.[0];
          if (preferredAddress) {
            setSelectedAddr(preferredAddress.id);
            if (preferredAddress.id !== preferredAddressId) {
              const label = [preferredAddress.address, preferredAddress.city].filter(Boolean).join(', ');
              persistDeliverySelection({ addressId: preferredAddress.id, label });
            }
          } else {
            setShowAddrForm(true);
          }
        });
    return () => { active = false; };
  }, [addressReload, authReady, userId]);

  const effectiveMinimumOrderValue = Math.max(minimumOrderValue, zoneQuote?.minimum_order_value || 0);
  const deliveryFee = zoneQuote
    ? (zoneQuote.free_delivery_threshold != null && cartSubtotal >= zoneQuote.free_delivery_threshold ? 0 : Number(zoneQuote.delivery_fee))
    : (cartSubtotal >= freeThresholdSetting ? 0 : deliveryFeeSetting);
  const total = cartSubtotal - discount + deliveryFee;

  useEffect(() => {
    let active = true;
    const selectedAddress = addresses.find((address) => address.id === selectedAddr);
    if (!selectedAddress?.pincode?.trim()) {
      setZoneQuote(null);
      setZoneAvailability('legacy');
      return () => { active = false; };
    }
    setZoneAvailability('loading');
    (async () => {
      const { data: activeZones, error: zoneListError } = await supabase
        .from('delivery_zones').select('id').eq('is_active', true).limit(1);
      if (!active) return;
      // No configured zones (or an older database without Part 08) preserves
      // the established store-radius and global delivery-fee experience.
      const missingZoneSchema = zoneListError && (zoneListError.code === 'PGRST205' || zoneListError.code === '42P01' || /does not exist|schema cache/i.test(zoneListError.message));
      if (zoneListError && !missingZoneSchema) {
        console.error('Delivery zone configuration could not be checked', zoneListError);
        setZoneQuote(null);
        setZoneAvailability('error');
        return;
      }
      if (missingZoneSchema || !activeZones?.length) {
        setZoneQuote(null);
        setZoneAvailability('legacy');
        return;
      }
      const { data, error } = await supabase.rpc('delivery_quote_for_postcode', {
        p_postal_code: selectedAddress.pincode?.trim() ?? '',
        p_subtotal: cartSubtotal,
      });
      if (!active) return;
      if (error) {
        console.error('Delivery zone quote failed', error);
        setZoneQuote(null);
        setZoneAvailability('error');
        return;
      }
      const quote = (Array.isArray(data) ? data[0] : data) as DeliveryZoneQuote | null;
      if (!quote?.serviceable) {
        setZoneQuote(null);
        setZoneAvailability('unavailable');
        return;
      }
      setZoneQuote(quote);
      setZoneAvailability(cartSubtotal < Number(quote.minimum_order_value || 0) ? 'minimum' : 'serviceable');
    })();
    return () => { active = false; };
  }, [addresses, selectedAddr, cartSubtotal]);

  const saveAddress = async () => {
    if (!newAddr.name || !newAddr.phone || !newAddr.address || !newAddr.pincode) {
      showToast('Please fill all required fields', 'error');
      return;
    }
    if (newAddr.latitude == null || newAddr.longitude == null) {
      showToast('Please capture your location using the button below', 'error');
      return;
    }
    if (userId && editingAddressId) {
      const { data, error } = await supabase
        .from('addresses')
        .update({ ...newAddr })
        .eq('id', editingAddressId)
        .eq('user_id', userId)
        .select()
        .single();
      if (error || !data) {
        showToast(error?.message || 'Address could not be updated. Please try again.', 'error');
        return;
      }
      setAddresses((current) => current.map((address) => address.id === data.id ? data : address));
      setSelectedAddr(data.id);
      persistDeliverySelection({
        addressId: data.id,
        label: [data.address, data.city].filter(Boolean).join(', '),
      });
      setEditingAddressId(null);
    } else if (userId) {
      const { data, error } = await supabase
        .from('addresses')
        .insert({ ...newAddr, user_id: userId })
        .select()
        .single();
      if (error || !data) {
        showToast(error?.message || 'Address could not be saved. Please try again.', 'error');
        return;
      }
      setAddresses((current) => [...current, data]);
      setSelectedAddr(data.id);
      persistDeliverySelection({
        addressId: data.id,
        label: [data.address, data.city].filter(Boolean).join(', '),
      });
      setEditingAddressId(null);
    }
    setShowAddrForm(false);
    showToast('Address saved');
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      showToast('Geolocation is not supported by your browser', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setNewAddr((current) => ({ ...current, latitude: position.coords.latitude, longitude: position.coords.longitude }));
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

  const applyCoupon = async () => {
    const code = coupon.trim().toUpperCase();
    if (!code) return;
    setCouponLoading(true);
    try {
      const { data, error } = await supabase
        .from('coupons')
        .select('*')
        .eq('code', code)
        .eq('is_active', true)
        .maybeSingle();

      if (error) {
        console.error('Coupon validation query failed', error);
        setDiscount(0);
        setAppliedCoupon(null);
        setAppliedCouponId(null);
        showToast('Could not validate this coupon. Please try again.', 'error');
        setCouponLoading(false);
        return;
      }

      if (!data) {
        setDiscount(0);
        setAppliedCoupon(null);
        setAppliedCouponId(null);
        showToast("Coupon isn't valid for this order.", 'error');
        setCouponLoading(false);
        return;
      }

      const now = new Date();
      if (data.expiry && new Date(data.expiry) < now) {
        setDiscount(0);
        setAppliedCoupon(null);
        setAppliedCouponId(null);
        showToast('This coupon has expired.', 'error');
        setCouponLoading(false);
        return;
      }

      if (data.used_count >= data.usage_limit) {
        setDiscount(0);
        setAppliedCoupon(null);
        setAppliedCouponId(null);
        showToast('This coupon has reached its usage limit.', 'error');
        setCouponLoading(false);
        return;
      }

      if (cartSubtotal < data.min_order) {
        setDiscount(0);
        setAppliedCoupon(null);
        setAppliedCouponId(null);
        showToast(`Add ${formatPrice(data.min_order - cartSubtotal)} more to use this coupon.`, 'error');
        setCouponLoading(false);
        return;
      }

      let calcDiscount = 0;
      if (data.discount_type === 'percent') {
        calcDiscount = Math.min(
          (cartSubtotal * data.discount_value) / 100,
          data.max_discount > 0 ? data.max_discount : Infinity
        );
      } else {
        calcDiscount = data.discount_value;
      }
      calcDiscount = Math.min(calcDiscount, cartSubtotal);

      setDiscount(calcDiscount);
      setAppliedCoupon(code);
      setAppliedCouponId(data.id);
      showToast(`Coupon applied! You saved ${formatPrice(calcDiscount)}`);
    } catch (error) {
      console.error('Coupon validation failed', error);
      setDiscount(0);
      setAppliedCoupon(null);
      setAppliedCouponId(null);
      showToast('Failed to validate coupon. Please try again.', 'error');
    }
    setCouponLoading(false);
  };

  const removeCoupon = () => {
    setDiscount(0);
    setAppliedCoupon(null);
    setAppliedCouponId(null);
    setCoupon('');
    showToast('Coupon removed', 'info');
  };

  const placeOrder = async () => {
    if (!userId) {
      showToast('Please login to place an order', 'error');
      navigate('/login', { state: { from: '/checkout' } });
      return;
    }

    const addr = addresses.find((a) => a.id === selectedAddr);
    if (!addr) {
      showToast('Please select a delivery address', 'error');
      setStep(1);
      return;
    }
    const deliveryCoordinates = getDeliveryCoordinates(addr);
    if (!deliveryCoordinates) {
      setNewAddr({
        label: addr.label || 'Home',
        name: addr.name,
        phone: addr.phone,
        address: addr.address,
        city: addr.city || '',
        state: addr.state || '',
        pincode: addr.pincode || '',
        landmark: addr.landmark || '',
        latitude: null,
        longitude: null,
      });
      setEditingAddressId(userId ? addr.id : null);
      setShowAddrForm(true);
      setStep(1);
      showToast('This address has no saved delivery location. Confirm the details, capture your location, and save it again.', 'error');
      return;
    }
    if (devSettingsLoading) {
      showToast('Checkout settings are still loading. Please try again.', 'error');
      return;
    }
    if (devSettingsError) {
      showToast(devSettingsError, 'error');
      return;
    }
    if (zoneAvailability === 'loading') {
      showToast('Checking delivery availability for this postal code. Please try again.', 'error');
      return;
    }
    if (zoneAvailability === 'unavailable' || zoneAvailability === 'error') {
      showToast(zoneAvailability === 'error' ? 'Delivery availability could not be verified. Please retry.' : 'Delivery is not available for this postal code.', 'error');
      return;
    }
    if (cartSubtotal < effectiveMinimumOrderValue) {
      showToast(`The minimum order for this address is ${formatPrice(effectiveMinimumOrderValue)}.`, 'error');
      return;
    }
    if (total < codMinimum || total > codMaximum) {
      showToast(`Cash on Delivery is available for totals from ${formatPrice(codMinimum)} to ${formatPrice(codMaximum)}.`, 'error');
      return;
    }
    if (!codEnabled) {
      showToast('Ordering is temporarily unavailable because Cash on Delivery is disabled.', 'error');
      return;
    }

    setPlacing(true);
    setOrderError('');

    try {
      const { data: session } = await supabase.auth.getSession();
      const token = session.session?.access_token;
      if (!token) {
        showToast('Authentication error. Please login again.', 'error');
        navigate('/login', { state: { from: '/checkout' } });
        return;
      }

      const checkoutPayload = {
        items: cart.map((item) => ({
          product_id: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
        })),
        address: { ...addr, ...deliveryCoordinates, delivery_instructions: deliveryInstructions.trim().slice(0, 400) },
        payment_method: payment,
        coupon_code: appliedCoupon,
        coupon_id: appliedCouponId,
      };
      // Keep the same key for retries of an identical checkout payload. If the
      // customer changes cart/address/coupon, the fingerprint creates a new key.
      const idempotencyKey = await getIdempotencyKey('checkout', { customer_id: userId, ...checkoutPayload });
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/place-order`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ ...checkoutPayload, idempotency_key: idempotencyKey }),
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.error || 'Failed to place order');
      }

      clearIdempotencyKey('checkout');
      clearCart();
      showToast('Order placed successfully!');
      navigate(`/order-success?id=${result.order.id}&num=${result.order.order_number}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to place order. Please try again.';
      setOrderError(message);
      showToast(message, 'error');
    } finally {
      setPlacing(false);
    }
  };

  const steps = ['Address', 'Delivery', 'Payment'];

  if (!authReady) {
    return (
      <div className="ds-page mx-auto max-w-lg px-4 py-16 text-center" role="status">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-brand-green" />
        <p className="mt-3 text-sm text-gray-600">Checking your account…</p>
      </div>
    );
  }

  if (!userId) {
    return (
      <div className="ds-page mx-auto max-w-lg px-4 py-16 text-center">
        <div className="ds-card p-8">
          <h1 className="text-2xl font-bold text-brand-charcoal">Sign in to checkout</h1>
          <p className="mt-2 text-sm text-gray-600">Your cart is saved. Sign in or create an account to add a delivery address and place your order.</p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/login" state={{ from: '/checkout' }} className="rounded-xl bg-brand-green px-5 py-3 text-sm font-bold text-white hover:bg-orange-800">
              Sign in
            </Link>
            <Link to="/signup" state={{ from: '/checkout' }} className="rounded-xl border border-gray-200 px-5 py-3 text-sm font-bold text-brand-charcoal hover:bg-gray-50">
              Create account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ds-page checkout-page mx-auto max-w-5xl px-4 py-7">
      <div className="mb-6 flex items-center gap-2">
        <Link to="/products" className="rounded-lg p-1.5 hover:bg-gray-100">
          <ChevronLeft className="h-5 w-5 text-brand-charcoal" />
        </Link>
        <h1 className="text-2xl font-bold text-brand-charcoal">Checkout</h1>
      </div>

      {/* Stepper */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${
                step > i + 1
                  ? 'bg-brand-green text-white'
                  : step === i + 1
                  ? 'bg-brand-green text-white ring-4 ring-brand-green-50'
                  : 'bg-gray-100 text-brand-charcoal'
              }`}
            >
              {step > i + 1 ? <Check className="h-4 w-4" /> : i + 1}
            </div>
            <div className="hidden sm:block text-sm">
              <div className="font-semibold text-brand-charcoal">{s}</div>
            </div>
            {i < steps.length - 1 && <div className="h-0.5 w-10 bg-gray-200" />}
          </div>
        ))}
      </div>

      {!devSettingsLoading && !devSettingsError && !storeAccepting && <div role="status" className="mb-4 rounded-xl bg-orange-50 p-4 text-sm text-orange-900">{devSettings.store_status_message || 'Direct ordering is not available right now. Please contact the bakery.'}</div>}
      {orderError && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{orderError}</span>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-2">
          {/* Step 1: Address */}
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="ds-card p-5"
              >
                <h2 className="mb-4 font-bold text-gray-900">Delivery Address</h2>
                {addressError && (
                  <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                    <span>{addressError}</span>
                    <button
                      onClick={() => setAddressReload((revision) => revision + 1)}
                      className="shrink-0 font-semibold underline"
                    >
                      Try again
                    </button>
                  </div>
                )}

                {addresses.length > 0 && !showAddrForm && (
                  <div className="space-y-3">
                    {addresses.map((a) => (
                      <button
                        key={a.id}
                        onClick={() => {
                          setSelectedAddr(a.id);
                          setEditingAddressId(null);
                          const saved = persistDeliverySelection({
                            addressId: a.id,
                            label: [a.address, a.city].filter(Boolean).join(', '),
                          });
                          if (!saved) showToast('Address selected for this order, but could not be saved as your preferred location.', 'error');
                        }}
                        className={`flex w-full items-start gap-3 rounded-xl border-2 p-4 text-left transition ${
                          selectedAddr === a.id
                            ? 'border-green-600 bg-green-50'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <MapPin className="mt-0.5 h-5 w-5 text-green-600 shrink-0" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-gray-900">{a.name}</span>
                            <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{a.label}</span>
                          </div>
                          <p className="mt-1 text-sm text-gray-600">{a.address}</p>
                          <p className="text-sm text-gray-600">
                            {a.city}, {a.state} - {a.pincode}
                          </p>
                          <p className="text-sm text-gray-500">{a.phone}</p>
                        </div>
                        {selectedAddr === a.id && (
                          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-green">
                            <Check className="h-4 w-4 text-white" />
                          </div>
                        )}
                      </button>
                    ))}
                    <button
                      onClick={() => {
                        setEditingAddressId(null);
                        setShowAddrForm(true);
                      }}
                      className="w-full rounded-xl border-2 border-dashed border-gray-300 py-3 text-sm font-semibold text-gray-600 hover:border-green-400 hover:text-green-600"
                    >
                      + Add New Address
                    </button>
                  </div>
                )}

                {showAddrForm && (
                  <div className="space-y-3">
                    <div className="flex gap-2">
                      {['Home', 'Work', 'Other'].map((l) => (
                        <button
                          key={l}
                          onClick={() => setNewAddr({ ...newAddr, label: l })}
                          className={`rounded-lg px-4 py-1.5 text-sm font-medium ${
                            newAddr.label === l
                              ? 'bg-brand-green text-white'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        placeholder="Full Name *"
                        value={newAddr.name}
                        onChange={(e) => setNewAddr({ ...newAddr, name: e.target.value })}
                        className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"
                      />
                      <input
                        placeholder="Phone Number *"
                        value={newAddr.phone}
                        onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })}
                        className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"
                      />
                    </div>
                    <input
                      placeholder="Full Address *"
                      value={newAddr.address}
                      onChange={(e) => setNewAddr({ ...newAddr, address: e.target.value })}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"
                    />
                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        placeholder="City"
                        value={newAddr.city}
                        onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                        className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"
                      />
                      <input
                        placeholder="State"
                        value={newAddr.state}
                        onChange={(e) => setNewAddr({ ...newAddr, state: e.target.value })}
                        className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"
                      />
                      <input
                        placeholder="PIN code *"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        value={newAddr.pincode}
                        onChange={(e) => setNewAddr({ ...newAddr, pincode: e.target.value })}
                        className="rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"
                      />
                    </div>
                    <button type="button" onClick={useCurrentLocation} disabled={locating} className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50">
                      <Navigation className="h-4 w-4" />
                      {locating ? 'Capturing location…' : newAddr.latitude != null ? 'Location captured' : 'Use current location'}
                    </button>
                    {newAddr.latitude != null && (
                      <p className="text-xs text-gray-500">Coordinates: {newAddr.latitude.toFixed(5)}, {newAddr.longitude?.toFixed(5)}</p>
                    )}
                    <input
                      placeholder="Landmark (optional)"
                      value={newAddr.landmark}
                      onChange={(e) => setNewAddr({ ...newAddr, landmark: e.target.value })}
                      className="w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={saveAddress}
                        className="rounded-lg bg-brand-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-orange-800"
                      >
                        {editingAddressId ? 'Update Address' : 'Save Address'}
                      </button>
                      {addresses.length > 0 && (
                        <button
                          onClick={() => {
                            setEditingAddressId(null);
                            setShowAddrForm(false);
                          }}
                          className="rounded-lg border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-600"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {selectedAddr && !showAddrForm && (
                  <>
                  <button
                    onClick={() => setStep(2)}
                    disabled={['loading', 'minimum', 'unavailable', 'error'].includes(zoneAvailability)}
                    className="mt-4 w-full rounded-xl bg-brand-green py-3 text-sm font-semibold text-white hover:bg-orange-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {zoneAvailability === 'loading' ? 'Checking delivery…' : 'Continue to Delivery'}
                  </button>
                  {zoneAvailability === 'unavailable' && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-3 text-xs text-red-700">Delivery is not available at this postal code. Choose another saved address or contact support.</p>}
                  {zoneAvailability === 'minimum' && <p role="status" className="mt-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">This delivery area has a minimum basket value of {formatPrice(effectiveMinimumOrderValue)}.</p>}
                  {zoneAvailability === 'error' && <p role="alert" className="mt-2 rounded-lg bg-red-50 p-3 text-xs text-red-700">Could not verify delivery coverage. Please retry or contact support.</p>}
                  </>
                )}
              </motion.div>
            )}

            {/* Step 2: Delivery */}
            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="ds-card p-5"
              >
                <h2 className="mb-4 font-bold text-gray-900">Delivery</h2>
                <div className="flex items-center gap-3 rounded-xl border-2 border-green-600 bg-green-50 p-4">
                  <Truck className="h-5 w-5 text-green-600" />
                  <div className="flex-1">
                    <div className="font-semibold text-gray-900">Standard Delivery</div>
                    <p className="text-sm text-gray-500">{zoneQuote ? `${zoneQuote.zone_name} · estimated ${zoneQuote.estimated_min_days}–${zoneQuote.estimated_max_days} days` : 'Delivery time is confirmed by the store.'}</p>
                  </div>
                  <span className="font-bold text-gray-900">
                    {deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}
                  </span>
                </div>
                <label className="mt-4 block text-xs font-semibold text-gray-600">Delivery instructions (optional)
                  <textarea rows={2} maxLength={400} value={deliveryInstructions} onChange={(event) => setDeliveryInstructions(event.target.value)} placeholder="Gate number, landmark details or safe-drop preference" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-normal outline-none focus:border-green-500" />
                  <span className="mt-1 block text-right text-[11px] font-normal text-gray-400">{deliveryInstructions.length}/400</span>
                </label>
                <div className="mt-4 flex gap-2">
                  <button onClick={() => setStep(1)} className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-600">
                    Back
                  </button>
                  <button
                    onClick={() => setStep(3)}
                    className="flex-1 rounded-xl bg-brand-green py-3 text-sm font-semibold text-white hover:bg-orange-800"
                  >
                    Continue to Payment
                  </button>
                </div>
              </motion.div>
            )}

            {/* Step 3: Payment */}
            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="ds-card p-5"
              >
                <h2 className="mb-4 font-bold text-gray-900">Payment Method</h2>
                <div className="space-y-3">
                  {[
                    { id: 'COD', label: 'Cash on Delivery', desc: 'Pay when you receive', icon: Banknote, enabled: codEnabled },
                  ].filter((p) => p.enabled).map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setPayment(p.id)}
                      className={`flex w-full items-center gap-3 rounded-xl border-2 p-4 text-left ${
                        payment === p.id ? 'border-green-600 bg-green-50' : 'border-gray-200'
                      }`}
                    >
                      <p.icon className="h-5 w-5 text-green-600" />
                      <div className="flex-1">
                        <div className="font-semibold text-gray-900">{p.label}</div>
                        <p className="text-sm text-gray-500">{p.desc}</p>
                      </div>
                      {payment === p.id && (
                        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-green">
                          <Check className="h-4 w-4 text-white" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-gray-400">
                  Online payments are unavailable until a payment provider is configured. Orders remain pending until the store confirms them.
                </p>
                {!codEnabled && <p className="mt-2 text-sm text-red-600">Ordering is temporarily unavailable because no payment method is enabled.</p>}
                {devSettingsLoading && <p className="mt-2 text-sm text-gray-500">Loading checkout settings…</p>}
                {devSettingsError && <p role="alert" className="mt-2 text-sm text-red-600">{devSettingsError}</p>}
                <div className="mt-4 flex gap-2">
                  <button onClick={() => setStep(2)} className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-600">
                    Back
                  </button>
                  <button
                    onClick={placeOrder}
                    disabled={placing || !storeAccepting || !codEnabled || devSettingsLoading || Boolean(devSettingsError)}
                    className="flex-1 rounded-xl bg-brand-green py-3 text-sm font-semibold text-white hover:bg-orange-800 disabled:opacity-50"
                  >
                    {placing ? (
                      <span className="flex items-center justify-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Placing Order...
                      </span>
                    ) : (
                      `Place Order · ${formatPrice(total)}`
                    )}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Order summary */}
        <div className="md:col-span-1">
          <div className="sticky top-24 ds-card p-5">
            <h3 className="mb-3 font-bold text-gray-900">Order Summary</h3>
            <div className="max-h-40 space-y-2 overflow-y-auto">
              {cart.map((item) => (
                <div key={item.product.id} className="flex items-center gap-2 text-sm">
                  <img src={item.product.image || ''} alt="" className="h-10 w-10 rounded-lg object-cover" />
                  <div className="flex-1">
                    <div className="font-medium text-gray-800 line-clamp-1">{item.product.name}</div>
                    <div className="text-xs text-gray-500">Qty {item.quantity}</div>
                  </div>
                  <span className="font-medium">{formatPrice(item.product.price * item.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              {appliedCoupon ? (
                <div className="flex w-full items-center justify-between rounded-lg bg-green-50 px-3 py-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-green-700">
                    <Check className="h-4 w-4" /> {appliedCoupon}
                  </span>
                  <button onClick={removeCoupon} className="text-xs font-semibold text-red-500 hover:text-red-600">
                    REMOVE
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative flex-1">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <input
                      value={coupon}
                      onChange={(e) => setCoupon(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && applyCoupon()}
                      placeholder="Coupon code"
                      className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-green-500"
                    />
                  </div>
                  <button
                    onClick={applyCoupon}
                    disabled={couponLoading}
                    className="rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {couponLoading ? '...' : 'Apply'}
                  </button>
                </>
              )}
            </div>
            <div className="mt-3 space-y-1.5 border-t border-gray-100 pt-3 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span><span>{formatPrice(cartSubtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-green-600">
                  <span>Discount</span><span>-{formatPrice(discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-gray-600">
                <span>Delivery</span><span>{deliveryFee === 0 ? 'FREE' : formatPrice(deliveryFee)}</span>
              </div>
              <div className="flex justify-between border-t border-gray-100 pt-1.5 font-bold text-gray-900">
                <span>Total</span><span>{formatPrice(total)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
