type StoredAttempt = {
  fingerprint: string;
  key: string;
};

const memoryAttempts = new Map<string, { serialized: string; key: string }>();

function newKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function fingerprint(serialized: string): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

/**
 * Returns a stable key for identical retries in this tab, including after a
 * reload when sessionStorage is available. Only a SHA-256 payload fingerprint
 * is persisted; addresses and other checkout data are never written here.
 */
export async function getIdempotencyKey(scope: 'checkout' | 'pos', payload: unknown): Promise<string> {
  const serialized = JSON.stringify(payload);
  const digest = await fingerprint(serialized);

  if (digest && typeof window !== 'undefined') {
    const storageKey = `the-daily-shop:idempotency:${scope}:v1`;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) {
        const stored = JSON.parse(raw) as StoredAttempt;
        if (stored.fingerprint === digest && /^[A-Za-z0-9._:-]{8,128}$/.test(stored.key)) {
          return stored.key;
        }
      }
      const key = newKey();
      window.sessionStorage.setItem(storageKey, JSON.stringify({ fingerprint: digest, key } satisfies StoredAttempt));
      return key;
    } catch (error) {
      console.warn('Session storage is unavailable for request idempotency; using in-memory retry protection.', error);
    }
  }

  const existing = memoryAttempts.get(scope);
  if (existing?.serialized === serialized) return existing.key;
  const key = newKey();
  memoryAttempts.set(scope, { serialized, key });
  return key;
}

export function clearIdempotencyKey(scope: 'checkout' | 'pos') {
  memoryAttempts.delete(scope);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(`the-daily-shop:idempotency:${scope}:v1`);
  } catch (error) {
    console.warn('Could not clear the completed request idempotency key.', error);
  }
}
