import { motion } from 'framer-motion';
import { Flag, CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { useFeatureFlags } from '@/lib/useDeveloperCMS';
import { useStore } from '@/store/StoreContext';

const CATEGORY_LABELS: Record<string, string> = {
  automation: 'Automation',
  payment: 'Payments',
  customer: 'Customer',
  order: 'Orders',
  marketing: 'Marketing',
  appearance: 'Appearance',
  general: 'General',
};

export default function FeatureManager() {
  const { flags, loading, toggleFlag } = useFeatureFlags();
  const { showToast } = useStore();

  const handleToggle = async (id: string, name: string, enabled: boolean, status: string) => {
    if (status === 'not_installed') {
      showToast(`${name} is not installed — development required.`, 'error');
      return;
    }
    if (status === 'not_configured') {
      showToast(`${name} requires configuration before enabling.`, 'info');
      return;
    }
    try {
      await toggleFlag(id, enabled);
      showToast(`${name} ${enabled ? 'enabled' : 'disabled'}`);
    } catch {
      showToast('Failed to toggle feature', 'error');
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-green-500" />
      </div>
    );
  }

  const grouped = flags.reduce<Record<string, typeof flags>>((acc, f) => {
    (acc[f.category] ||= []).push(f);
    return acc;
  }, {});

  return (
    <div>
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-bold text-white">
          <Flag className="h-5 w-5 text-green-400" /> Feature Manager
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Enable, disable, and monitor features. Toggles only control existing functionality — they do not create new features.
        </p>
      </div>

      {Object.entries(grouped).map(([category, categoryFlags]) => (
        <div key={category} className="mb-8">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-gray-600">
            {CATEGORY_LABELS[category] || category}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categoryFlags.map((flag, i) => {
              const isNotInstalled = flag.status === 'not_installed';
              const isNotConfigured = flag.status === 'not_configured';
              const disabled = isNotInstalled || isNotConfigured;

              return (
                <motion.div
                  key={flag.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className={`rounded-xl border p-5 transition ${
                    disabled
                      ? 'border-gray-800/50 bg-gray-900/20 opacity-70'
                      : 'border-gray-800 bg-gray-900/50 hover:border-gray-700'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <p className="text-sm font-bold text-white">{flag.name}</p>
                      <p className="mt-1 text-xs leading-relaxed text-gray-500">{flag.description}</p>
                    </div>
                    {isNotInstalled ? (
                      <XCircle className="h-5 w-5 shrink-0 text-red-500/50" />
                    ) : isNotConfigured ? (
                      <AlertCircle className="h-5 w-5 shrink-0 text-yellow-500/50" />
                    ) : flag.is_enabled ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-green-400" />
                    ) : (
                      <XCircle className="h-5 w-5 shrink-0 text-gray-600" />
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${
                        isNotInstalled
                          ? 'bg-red-500/10 text-red-400'
                          : isNotConfigured
                          ? 'bg-yellow-500/10 text-yellow-400'
                          : flag.is_enabled
                          ? 'bg-green-500/10 text-green-400'
                          : 'bg-gray-800 text-gray-500'
                      }`}
                    >
                      {isNotInstalled
                        ? 'Not Installed'
                        : isNotConfigured
                        ? 'Not Configured'
                        : flag.is_enabled
                        ? 'ON'
                        : 'OFF'}
                    </span>

                    <button
                      onClick={() => handleToggle(flag.id, flag.name, !flag.is_enabled, flag.status)}
                      disabled={disabled}
                      className={`relative h-6 w-11 rounded-full transition ${
                        flag.is_enabled && !disabled ? 'bg-green-500' : 'bg-gray-700'
                      } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                    >
                      <span
                        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                          flag.is_enabled && !disabled ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {isNotInstalled && (
                    <p className="mt-2 text-[10px] text-gray-600">Development required to install this feature.</p>
                  )}
                  {isNotConfigured && (
                    <p className="mt-2 text-[10px] text-gray-600">Configure credentials in Settings before enabling.</p>
                  )}
                </motion.div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
