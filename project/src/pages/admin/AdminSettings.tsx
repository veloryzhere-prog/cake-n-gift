import { useCallback, useEffect, useState } from 'react';
import { Clock, MapPin, Save, Store, Loader2, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useStore } from '@/store/StoreContext';
import BrandAssetsManager from '@/pages/admin/BrandAssetsManager';
import LaunchReadiness from '@/components/admin/LaunchReadiness';

type SettingsForm = {
  store_name: string; email: string; phone: string; whatsapp: string; address: string;
  secondary_phone: string; swiggy_url: string; zomato_url: string; instagram_url: string; facebook_url: string;
  opening_time: string; closing_time: string; delivery_radius_km: string; store_lat: string; store_lng: string;
  about_text: string; contact_information: string; offers_text: string; return_policy: string;
  refund_policy: string; delivery_policy: string; terms_text: string; privacy_policy: string;
  order_tracking_information: string; help_center_information: string;
};

const initialForm: SettingsForm = {
  store_name: '', email: '', phone: '', whatsapp: '', address: '', opening_time: '', closing_time: '', secondary_phone: '', swiggy_url: '', zomato_url: '', instagram_url: '', facebook_url: '',
  delivery_radius_km: '3', store_lat: '', store_lng: '', about_text: '', contact_information: '', offers_text: '',
  return_policy: '', refund_policy: '', delivery_policy: '', terms_text: '', privacy_policy: '',
  order_tracking_information: '', help_center_information: '',
};

export default function AdminSettings() {
  const { showToast } = useStore();
  const [form, setForm] = useState<SettingsForm>(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase.from('store_settings').select('*').eq('id', 1).maybeSingle();
    if (loadError || !data) {
      setError(loadError?.message || 'Store settings have not been configured yet.');
      setLoading(false);
      return;
    }
    setForm({
      ...initialForm,
      ...Object.fromEntries(Object.keys(initialForm).map((key) => [key, data[key] == null ? '' : String(data[key])])),
      opening_time: data.opening_time?.slice(0, 5) || initialForm.opening_time,
      closing_time: data.closing_time?.slice(0, 5) || initialForm.closing_time,
    } as SettingsForm);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const update = (field: keyof SettingsForm, value: string) => setForm((current) => ({ ...current, [field]: value }));

  const save = async () => {
    if (saving) return;
    if (!form.store_name.trim() || !form.phone.trim() || !form.address.trim()) {
      setError('Store name, phone number, and address are required.');
      return;
    }
    const radius = Number(form.delivery_radius_km);
    const latitude = Number(form.store_lat);
    const longitude = Number(form.store_lng);
    if (!form.store_lat.trim() || !form.store_lng.trim() || !Number.isFinite(radius) || radius <= 0 || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      setError('Enter a positive delivery radius and valid latitude/longitude coordinates.');
      return;
    }
    if (!form.opening_time || !form.closing_time) { setError('Confirm opening and closing times before saving.'); return; }
    for (const [label,value] of [['Swiggy',form.swiggy_url],['Zomato',form.zomato_url],['Instagram',form.instagram_url],['Facebook',form.facebook_url]]) { if (value && !/^https:\/\//i.test(value)) { setError(`${label} must be an HTTPS URL.`); return; } }
    setSaving(true);
    setError('');
    const payload = {
      ...form,
      delivery_radius_km: radius,
      store_lat: latitude,
      store_lng: longitude,
      opening_hours: `${form.opening_time} – ${form.closing_time}`,
      updated_at: new Date().toISOString(),
    };
    const { data, error: saveError } = await supabase.from('store_settings').update(payload).eq('id', 1).select().single();
    if (saveError || !data) {
      setError(saveError?.message || 'Settings could not be saved. No changes were confirmed.');
      showToast(saveError?.message || 'Settings could not be saved.', 'error');
      setSaving(false);
      return;
    }
    setForm((current) => ({ ...current, ...Object.fromEntries(Object.keys(initialForm).map((key) => [key, data[key] == null ? '' : String(data[key])])) } as SettingsForm));
    showToast('Store settings saved and published.');
    setSaving(false);
  };

  const renderInput = (label: string, field: keyof SettingsForm, options: { type?: string; required?: boolean } = {}) => (
    <label className="block text-sm font-medium text-gray-700">
      {label}{options.required && ' *'}
      <input type={options.type || 'text'} required={options.required} value={form[field]} onChange={(event) => update(field, event.target.value)} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" />
    </label>
  );
  const renderArea = (label: string, field: keyof SettingsForm) => (
    <label className="block text-sm font-medium text-gray-700">{label}<textarea value={form[field]} onChange={(event) => update(field, event.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-green-500" /></label>
  );

  if (loading) return <div className="space-y-4"><div className="h-40 animate-pulse rounded-2xl bg-gray-100" /><div className="h-52 animate-pulse rounded-2xl bg-gray-100" /></div>;

  return (
    <div className="max-w-4xl">
      <div className="mb-6"><h1 className="text-2xl font-bold text-gray-900">Store Settings</h1><p className="mt-1 text-sm text-gray-500">Changes are written to the store configuration and become available across the storefront after save.</p></div>
      {error && <div className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <div className="space-y-6">
        <LaunchReadiness/><BrandAssetsManager />
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-100"><h2 className="mb-4 flex items-center gap-2 font-bold text-gray-900"><Store className="h-5 w-5 text-green-600" />Store information</h2><div className="grid gap-3 sm:grid-cols-2">{renderInput('Store name', 'store_name', { required: true })}{renderInput('Store email', 'email', { type: 'email' })}{renderInput('Phone / caller number', 'phone', { required: true })}{renderInput('WhatsApp number', 'whatsapp')}{renderInput('Secondary phone', 'secondary_phone')}{renderInput('Swiggy storefront', 'swiggy_url', {type:'url'})}{renderInput('Zomato storefront', 'zomato_url', {type:'url'})}{renderInput('Instagram', 'instagram_url', {type:'url'})}{renderInput('Facebook', 'facebook_url', {type:'url'})}{renderInput('Address', 'address', { required: true })}{renderArea('Contact information', 'contact_information')}</div></section>
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-100"><h2 className="mb-4 flex items-center gap-2 font-bold text-gray-900"><MapPin className="h-5 w-5 text-green-600" />Delivery area</h2><p className="mb-3 text-xs text-gray-500">Checkout uses these coordinates and the radius below—not address text—to determine delivery eligibility.</p><div className="grid gap-3 sm:grid-cols-2">{renderInput('Latitude', 'store_lat', { type: 'number', required: true })}{renderInput('Longitude', 'store_lng', { type: 'number', required: true })}{renderInput('Delivery radius (km)', 'delivery_radius_km', { type: 'number', required: true })}</div></section>
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-100"><h2 className="mb-4 flex items-center gap-2 font-bold text-gray-900"><Clock className="h-5 w-5 text-green-600" />Store hours</h2><div className="grid gap-3 sm:grid-cols-2">{renderInput('Opening time', 'opening_time', { type: 'time', required: true })}{renderInput('Closing time', 'closing_time', { type: 'time', required: true })}</div></section>
        <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-100"><h2 className="mb-4 flex items-center gap-2 font-bold text-gray-900"><ShieldCheck className="h-5 w-5 text-green-600" />Customer-facing content</h2><div className="grid gap-4 sm:grid-cols-2">{renderArea('About information', 'about_text')}{renderArea('Offers information', 'offers_text')}{renderArea('Return policy', 'return_policy')}{renderArea('Refund policy', 'refund_policy')}{renderArea('Delivery policy', 'delivery_policy')}{renderArea('Terms', 'terms_text')}{renderArea('Privacy policy', 'privacy_policy')}{renderArea('Order tracking information', 'order_tracking_information')}{renderArea('Help center information', 'help_center_information')}</div></section>
      </div>
      <button onClick={() => void save()} disabled={saving} className="mt-6 flex items-center gap-2 rounded-xl bg-green-600 px-6 py-3 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}{saving ? 'Saving…' : 'Save Settings'}</button>
    </div>
  );
}
