import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, Truck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import BrandLogo from '@/components/BrandLogo';

export default function DeliveryLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { data: authData, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!authData.user) throw new Error('Sign-in did not return a user. Please try again.');

      const { data: accessContext, error: accessError } = await supabase.rpc('get_my_access_context');
      if (accessError) {
        await supabase.auth.signOut();
        throw accessError;
      }
      const context = accessContext as { active?: boolean; permissions?: string[] } | null;
      if (context?.active && context.permissions?.includes('delivery.read_assigned')) {
        navigate('/delivery', { replace: true });
      } else {
        await supabase.auth.signOut();
        setError('This account does not have active delivery partner access.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-orange-50 to-amber-50 px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl bg-white p-8 ring-1 ring-gray-100 shadow-xl"
      >
        <div className="mb-6 text-center">
          <BrandLogo
            variant="wordmark"
            href={null}
            className="mx-auto h-20 w-56 mb-2"
            imageClassName="max-h-full w-full object-contain"
          />
          <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-orange-100 px-3 py-1">
            <Truck className="h-4 w-4 text-orange-600" />
            <span className="text-xs font-semibold text-orange-700">Delivery Partner Portal</span>
          </div>
          <h1 className="mt-3 text-2xl font-bold text-gray-900">Partner Login</h1>
          <p className="mt-1 text-sm text-gray-500">Sign in to manage your deliveries</p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              required
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-gray-200 py-3 pl-11 pr-4 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            />
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400" />
            <input
              required
              type={showPwd ? 'text' : 'password'}
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-gray-200 py-3 pl-11 pr-10 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100"
            />
            <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
              {showPwd ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-orange-500 py-3 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50 shadow-sm"
          >
            {loading ? 'Please wait...' : 'Login to Dashboard'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link to="/" className="text-sm text-gray-500 hover:text-gray-700">
            Back to Store
          </Link>
        </div>
      </motion.div>
    </div>
  );
}
