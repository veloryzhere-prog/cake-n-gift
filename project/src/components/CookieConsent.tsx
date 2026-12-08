import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Shield, Cookie, Check } from 'lucide-react';
import { useLegalPage } from '@/lib/useStoreConfig';
import { renderMarkdown } from '@/lib/markdown';

const CONSENT_KEY = 'tds_cookie_consent';

type ConsentState = {
  necessary: boolean;
  analytics: boolean;
  marketing: boolean;
  timestamp: string;
};

export function getCookieConsent(): ConsentState | null {
  const raw = localStorage.getItem(CONSENT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ConsentState;
  } catch {
    return null;
  }
}

export function CookieConsent() {
  const [show, setShow] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const { page } = useLegalPage('cookies');

  useEffect(() => {
    const existing = getCookieConsent();
    if (!existing) {
      const t = setTimeout(() => setShow(true), 1500);
      return () => clearTimeout(t);
    }
  }, []);

  const save = (a: boolean, m: boolean) => {
    const consent: ConsentState = {
      necessary: true,
      analytics: a,
      marketing: m,
      timestamp: new Date().toISOString(),
    };
    localStorage.setItem(CONSENT_KEY, JSON.stringify(consent));
    setShow(false);
  };

  if (!show) return null;

  return (
    <motion.div
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 100, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 200, damping: 25 }}
      className="cookie-consent-panel fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-2xl rounded-2xl bg-white p-5 shadow-xl ring-1 ring-gray-200"
    >
      {!showSettings ? (
        <div>
          <div className="flex items-start gap-3">
            <Cookie className="mt-0.5 h-6 w-6 shrink-0 text-green-600" />
            <div>
              <h3 className="font-bold text-gray-900">Cookie Preferences</h3>
              <p className="mt-1 text-sm text-gray-600">
                We use cookies to keep your cart, remember preferences, and improve your
                experience. Necessary cookies are always enabled. You can choose which optional
                cookies to allow.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => save(true, true)}
              className="rounded-xl bg-brand-green px-5 py-2 text-sm font-semibold text-white hover:bg-orange-800"
            >
              Accept All
            </button>
            <button
              onClick={() => save(false, false)}
              className="rounded-xl bg-gray-100 px-5 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-200"
            >
              Necessary Only
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="rounded-xl border border-gray-200 px-5 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-50"
            >
              Customize
            </button>
          </div>
        </div>
      ) : (
        <div>
          <h3 className="mb-4 flex items-center gap-2 font-bold text-gray-900">
            <Shield className="h-5 w-5 text-green-600" /> Cookie Settings
          </h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-green-50 p-3">
              <div>
                <span className="text-sm font-semibold text-gray-900">Necessary</span>
                <p className="text-xs text-gray-500">Auth, cart, security — always on</p>
              </div>
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-green">
                <Check className="h-4 w-4 text-white" />
              </div>
            </div>
            <label className="flex items-center justify-between rounded-xl bg-gray-50 p-3 cursor-pointer">
              <div>
                <span className="text-sm font-semibold text-gray-900">Analytics</span>
                <p className="text-xs text-gray-500">Understand site usage</p>
              </div>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="h-5 w-5 accent-brand-green"
              />
            </label>
            <label className="flex items-center justify-between rounded-xl bg-gray-50 p-3 cursor-pointer">
              <div>
                <span className="text-sm font-semibold text-gray-900">Marketing</span>
                <p className="text-xs text-gray-500">Show relevant offers</p>
              </div>
              <input
                type="checkbox"
                checked={marketing}
                onChange={(e) => setMarketing(e.target.checked)}
                className="h-5 w-5 accent-brand-green"
              />
            </label>
          </div>
          <button
            onClick={() => save(analytics, marketing)}
            className="mt-4 w-full rounded-xl bg-brand-green py-2.5 text-sm font-semibold text-white hover:bg-orange-800"
          >
            Save Preferences
          </button>
          {page && (
            <p className="mt-2 text-center text-xs text-gray-400">
              Read our full cookie policy on the Privacy page.
            </p>
          )}
        </div>
      )}
    </motion.div>
  );
}
