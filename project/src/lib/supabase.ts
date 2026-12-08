import { createClient, FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function validatePublicSupabaseConfig() {
  if (!url || !anonKey) {
    throw new Error('The Daily Shop backend is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for this environment.');
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('VITE_SUPABASE_URL must be a valid URL.');
  }
  const localHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !localHost) {
    throw new Error('VITE_SUPABASE_URL must use HTTPS outside local development.');
  }
  return { url: parsed.toString().replace(/\/$/, ''), anonKey };
}

const publicConfig = validatePublicSupabaseConfig();

export const supabase = createClient(publicConfig.url, publicConfig.anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

export type EdgeFunctionErrorDetails = {
  message: string;
  code: string | null;
  requestId: string | null;
  retryable: boolean | null;
};

/**
 * Supabase deliberately hides an Edge Function's response body behind an
 * error object for non-2xx responses. New functions add code/request_id/
 * retryable metadata while preserving the legacy string `error` property.
 */
export async function getFunctionErrorDetails(
  error: unknown,
  fallback: string,
  unavailableMessage = 'The service is unavailable. Please try again shortly.',
): Promise<EdgeFunctionErrorDetails> {
  if (error instanceof FunctionsHttpError && error.context instanceof Response) {
    try {
      const body = await error.context.clone().json() as {
        code?: unknown;
        error?: unknown;
        message?: unknown;
        request_id?: unknown;
        retryable?: unknown;
      };
      const message = typeof body.error === 'string' && body.error.trim()
        ? body.error
        : typeof body.message === 'string' && body.message.trim()
          ? body.message
          : body.code === 'NOT_FOUND' ? unavailableMessage : fallback;
      return {
        message,
        code: typeof body.code === 'string' ? body.code : null,
        requestId: typeof body.request_id === 'string' ? body.request_id : null,
        retryable: typeof body.retryable === 'boolean' ? body.retryable : null,
      };
    } catch {
      // Fall through to the generic message when a gateway returns non-JSON.
    }
  }

  if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) {
    return { message: unavailableMessage, code: null, requestId: null, retryable: true };
  }

  return {
    message: error instanceof Error && error.message ? error.message : fallback,
    code: null,
    requestId: null,
    retryable: null,
  };
}

/** Backward-compatible helper used by existing authentication/admin screens. */
export async function getFunctionErrorMessage(
  error: unknown,
  fallback: string,
  unavailableMessage = 'The sign-in service is unavailable. Please try again shortly.',
) {
  const details = await getFunctionErrorDetails(error, fallback, unavailableMessage);
  return details.message;
}
