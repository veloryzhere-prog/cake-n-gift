import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LoaderCircle, MailCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getAuthLandingPath } from '@/lib/auth';

const OTP_TYPES = new Set(['signup', 'email', 'recovery', 'magiclink', 'invite', 'email_change']);
const callbackOperations = new Map<string, Promise<string>>();

async function resolveAuthCallback(search: string, hash: string) {
  const params = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
  const providerError = params.get('error_description') || hashParams.get('error_description');
  if (providerError) throw new Error(providerError.replace(/\+/g, ' '));

  const tokenHash = params.get('token_hash');
  const type = params.get('type') || hashParams.get('type');
  if (tokenHash && type && OTP_TYPES.has(type)) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as 'signup' | 'email' | 'recovery' | 'magiclink' | 'invite' | 'email_change',
    });
    if (error) throw error;
    if (type === 'recovery') return '/reset-password';
    if (!data.user) throw new Error('Email link accepted without an active sign-in session.');
    return getAuthLandingPath(data.user.id);
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session?.user) {
    throw new Error('This sign-in link may have expired or already been used. Request a new email and try again.');
  }
  if (type === 'recovery') return '/reset-password';
  return getAuthLandingPath(data.session.user.id);
}

export default function AuthCallback() {
  const location = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const operationKey = `${location.search}${location.hash}`;
    let operation = callbackOperations.get(operationKey);
    if (!operation) {
      operation = resolveAuthCallback(location.search, location.hash);
      callbackOperations.set(operationKey, operation);
      void operation.then(
        () => callbackOperations.delete(operationKey),
        () => callbackOperations.delete(operationKey),
      );
    }

    void operation.then((destination) => {
      if (active) navigate(destination, { replace: true });
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'We could not verify this email link.');
    });

    return () => { active = false; };
  }, [location.hash, location.search, navigate]);

  return (
    <div className="grid min-h-[65vh] place-items-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-xl ring-1 ring-gray-100">
        {error ? (
          <>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700"><MailCheck className="h-7 w-7" /></div>
            <h1 className="mt-5 text-2xl font-semibold text-gray-950">Email link needs attention</h1>
            <p role="alert" className="mt-3 text-sm leading-6 text-gray-600">{error}</p>
            <Link to="/login" className="mt-6 inline-flex rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800">Return to sign in</Link>
          </>
        ) : (
          <>
            <LoaderCircle className="mx-auto h-9 w-9 animate-spin text-emerald-700" />
            <h1 className="mt-5 text-2xl font-semibold text-gray-950">Verifying your email</h1>
            <p className="mt-2 text-sm text-gray-500">Please keep this page open while we securely confirm your link.</p>
          </>
        )}
      </div>
    </div>
  );
}
