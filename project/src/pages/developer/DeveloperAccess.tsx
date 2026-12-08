import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Loader2 } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { getFunctionErrorMessage, supabase } from '@/lib/supabase';

export default function DeveloperAccess() {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('developer-auth', { body: { code } });
      if (invokeError) throw new Error(await getFunctionErrorMessage(invokeError, 'Unable to authenticate developer access.'));
      if (!data?.token_hash) throw new Error(data?.error || 'Developer access could not be started.');
      const { data: sessionData, error: verifyError } = await supabase.auth.verifyOtp({ type: 'magiclink', token_hash: data.token_hash });
      if (verifyError || !sessionData.session) throw verifyError || new Error('Developer session could not be created.');
      navigate('/developer', { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to authenticate developer access.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a] px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <BrandLogo variant="mark" className="mx-auto h-12 w-12 overflow-hidden rounded-xl bg-[#020617] p-0.5" imageClassName="h-full w-full object-cover" />
          <h1 className="mt-4 text-xl font-bold text-white">Developer Control Center</h1>
          <p className="mt-1 text-xs text-gray-500">Restricted access</p>
        </div>
        <form onSubmit={submit} className="rounded-2xl border border-gray-800 bg-gray-900/50 p-6 backdrop-blur">
          <label className="mb-1.5 block text-xs font-medium text-gray-400" htmlFor="developer-access-code">Developer access code</label>
          <input
            id="developer-access-code"
            type="password"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="one-time-code"
            required
            className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2.5 text-sm text-white outline-none focus:border-green-500"
          />
          {error && <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-400">{error}</p>}
          <button type="submit" disabled={loading} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            {loading ? 'Authenticating…' : 'Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
