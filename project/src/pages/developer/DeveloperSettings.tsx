import { motion } from 'framer-motion';
import { Settings, Store, Truck, CreditCard, Palette, Bell } from 'lucide-react';
import { useDevSettings } from '@/lib/useDeveloperCMS';
import { useStore } from '@/store/StoreContext';

export default function DeveloperSettings() {
  const { settings, loading, updateSetting } = useDevSettings();
  const { showToast } = useStore();

  const save = async (key: string, value: string) => {
    try {
      await updateSetting(key, value);
      showToast('Setting saved — live on website');
    } catch {
      showToast('Failed to save setting', 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <Settings className="h-5 w-5 text-green-400" /> Store Settings
        </h1>
        <p className="mt-1 text-sm text-gray-500">All changes go live immediately on the customer website.</p>
      </div>

      {/* Store Status */}
      <SettingCard icon={Store} title="Store Status" iconColor="text-green-400">
        <SettingRow label="Store Status">
          <select
            value={settings.store_status || 'open'}
            onChange={(e) => save('store_status', e.target.value)}
            className="dev-select"
          >
            <option value="open">Open — Normal ordering</option>
            <option value="closed">Temporarily Closed — Browse only</option>
            <option value="maintenance">Maintenance — Show maintenance message</option>
          </select>
        </SettingRow>
        <SettingRow label="Status Message (shown when not open)">
          <input
            value={settings.store_status_message || ''}
            onChange={(e) => save('store_status_message', e.target.value)}
            placeholder="e.g. We'll be back at 7 AM tomorrow"
            className="dev-input"
          />
        </SettingRow>
      </SettingCard>

      {/* Announcement Bar */}
      <SettingCard icon={Bell} title="Announcement Bar" iconColor="text-orange-400">
        <SettingRow label="Enable Announcement Bar">
          <select
            value={settings.announcement_enabled || 'false'}
            onChange={(e) => save('announcement_enabled', e.target.value)}
            className="dev-select"
          >
            <option value="false">Disabled</option>
            <option value="true">Enabled</option>
          </select>
        </SettingRow>
        <SettingRow label="Announcement Text">
          <input
            value={settings.announcement_text || ''}
            onChange={(e) => save('announcement_text', e.target.value)}
            placeholder="Free delivery on orders above ₹199"
            className="dev-input"
          />
        </SettingRow>
        <SettingRow label="Announcement Link (optional)">
          <input
            value={settings.announcement_link || ''}
            onChange={(e) => save('announcement_link', e.target.value)}
            placeholder="/offers"
            className="dev-input"
          />
        </SettingRow>
      </SettingCard>

      {/* Delivery */}
      <SettingCard icon={Truck} title="Delivery Settings" iconColor="text-blue-400">
        <div className="grid grid-cols-2 gap-4">
          <SettingRow label="Delivery Fee (₹)">
            <input
              type="number"
              value={settings.delivery_fee || '0'}
              onChange={(e) => save('delivery_fee', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
          <SettingRow label="Free Delivery Above (₹)">
            <input
              type="number"
              value={settings.free_delivery_threshold || '199'}
              onChange={(e) => save('free_delivery_threshold', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
          <SettingRow label="Minimum Order (₹)">
            <input
              type="number"
              value={settings.min_order_value || '0'}
              onChange={(e) => save('min_order_value', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
        </div>
      </SettingCard>

      {/* Payment */}
      <SettingCard icon={CreditCard} title="Payment Settings" iconColor="text-emerald-400">
        <p className="mb-4 text-sm text-amber-300">
          Online payment processing is not configured. UPI settings here do not enable checkout payments; Cash on Delivery is the only supported method.
        </p>
        <SettingRow label="UPI Enabled">
          <select
            value={settings.upi_enabled || 'true'}
            onChange={(e) => save('upi_enabled', e.target.value)}
            className="dev-select"
          >
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </SettingRow>
        <SettingRow label="UPI ID (for receiving payments)">
          <input
            value={settings.upi_id || ''}
            onChange={(e) => save('upi_id', e.target.value)}
            placeholder="yourname@upi"
            className="dev-input"
          />
        </SettingRow>
        <SettingRow label="COD Enabled">
          <select
            value={settings.cod_enabled || 'true'}
            onChange={(e) => save('cod_enabled', e.target.value)}
            className="dev-select"
          >
            <option value="true">Enabled</option>
            <option value="false">Disabled</option>
          </select>
        </SettingRow>
        <div className="grid grid-cols-2 gap-4">
          <SettingRow label="COD Min Amount (₹)">
            <input
              type="number"
              value={settings.cod_min || '0'}
              onChange={(e) => save('cod_min', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
          <SettingRow label="COD Max Amount (₹)">
            <input
              type="number"
              value={settings.cod_max || '5000'}
              onChange={(e) => save('cod_max', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
        </div>
      </SettingCard>

      {/* Order */}
      <SettingCard icon={Settings} title="Order Settings" iconColor="text-purple-400">
        <SettingRow label="Order Number Prefix">
          <input
            value={settings.order_prefix || 'DS-'}
            onChange={(e) => save('order_prefix', e.target.value)}
            className="dev-input"
          />
        </SettingRow>
        <SettingRow label="Refund Window (hours after delivery)">
          <input
            type="number"
            value={settings.refund_window_hours || '12'}
            onChange={(e) => save('refund_window_hours', e.target.value)}
            className="dev-input"
          />
        </SettingRow>
      </SettingCard>

      {/* Appearance */}
      <SettingCard icon={Palette} title="Appearance" iconColor="text-pink-400">
        <div className="grid grid-cols-2 gap-4">
          <SettingRow label="Primary Accent Color">
            <input
              value={settings.primary_accent || '#16a34a'}
              onChange={(e) => save('primary_accent', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
          <SettingRow label="Secondary Accent Color">
            <input
              value={settings.secondary_accent || '#ea580c'}
              onChange={(e) => save('secondary_accent', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
          <SettingRow label="Border Radius (px)">
            <input
              type="number"
              value={settings.border_radius || '12'}
              onChange={(e) => save('border_radius', e.target.value)}
              className="dev-input"
            />
          </SettingRow>
          <SettingRow label="Animation Intensity">
            <select
              value={settings.animation_intensity || 'medium'}
              onChange={(e) => save('animation_intensity', e.target.value)}
              className="dev-select"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </SettingRow>
        </div>
      </SettingCard>
    </div>
  );
}

function SettingCard({
  icon: Icon,
  title,
  iconColor,
  children,
}: {
  icon: typeof Settings;
  title: string;
  iconColor: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-4 rounded-xl border border-gray-800 bg-gray-900/50 p-5"
    >
      <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-white">
        <Icon className={`h-4 w-4 ${iconColor}`} /> {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </motion.div>
  );
}

function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-gray-400">{label}</label>
      {children}
    </div>
  );
}
