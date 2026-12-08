import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function PasswordReset() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError('We could not confirm your recovery session. Request a new reset link.');
      setHasSession(Boolean(data.session));
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setMessage('Your password has been updated. You can continue to your account.');
      window.setTimeout(() => navigate('/account', { replace: true }), 900);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Password could not be updated. Request a new reset link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-[65vh] place-items-center bg-[#f7f8f3] px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-7 shadow-xl ring-1 ring-gray-100 sm:p-9">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><LockKeyhole className="h-7 w-7" /></div>
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Account recovery</p>
        <h1 className="mt-2 text-2xl font-semibold text-gray-950">Choose a new password</h1>
        <p className="mt-2 text-sm leading-6 text-gray-500">Use at least 8 characters and choose a password you do not use elsewhere.</p>
        {!ready ? (
          <p role="status" className="mt-6 text-sm text-gray-500">Checking secure reset link…</p>
        ) : !hasSession ? (
          <div className="mt-6">
            <p role="alert" className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-5 text-amber-800">{error || 'This password-reset link is invalid or expired. Request a new one to continue.'}</p>
            <Link to="/login" className="mt-5 inline-flex font-semibold text-emerald-700 hover:text-emerald-900">Return to sign in</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-4">
            <label htmlFor="new-password" className="block text-sm font-medium text-gray-700">New password</label>
            <div className="relative">
              <input id="new-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-gray-200 px-4 py-3 pr-12 text-sm outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((shown) => !shown)} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
            </div>
            <div>
              <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-medium text-gray-700">Confirm new password</label>
              <input id="confirm-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" />
            </div>
            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
            <button type="submit" disabled={loading} className="w-full rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">{loading ? 'Updating password…' : 'Update password'}</button>
          </form>
        )}
      </div>
    </div>
  );
}
