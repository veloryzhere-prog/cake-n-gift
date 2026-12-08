import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Lock,
  Mail, ShieldCheck, Truck, User, UtensilsCrossed,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { getAuthLandingPath, getSafeReturnPath } from '@/lib/auth';
import BrandLogo from '@/components/BrandLogo';

type Props = { mode: 'login' | 'signup' };
type AuthStep = 'form' | 'verify' | 'forgot';
type OtpPurpose = 'signup' | 'email';
const EMAIL_RESEND_COOLDOWN_SECONDS = 60;
const CALLBACK_URL = `${window.location.origin}/auth/callback`;

function isRateLimitError(error: unknown) {
  return error instanceof Error && /rate limit|too many requests|security purposes/i.test(error.message);
}

function messageForAuthError(error: unknown) {
  if (!(error instanceof Error)) return 'We could not complete that request. Please try again.';
  const message = error.message.toLowerCase();
  if (message.includes('invalid login credentials')) return 'That email and password combination was not recognized.';
  if (message.includes('email not confirmed')) return 'Confirm your email first. We can send a fresh verification code.';
  if (message.includes('password should be')) return 'Use a password with at least 8 characters.';
  if (isRateLimitError(error)) {
    return 'Too many attempts. Wait a little and try again.';
  }
  return error.message;
}

export default function Auth({ mode }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState<AuthStep>('form');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>('signup');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState(
    searchParams.get('verified') === '1' ? 'Email verified. You can now sign in.' : '',
  );
  const [verificationRequired, setVerificationRequired] = useState(false);
  const isSignup = mode === 'signup';
  const emailValue = email.trim().toLowerCase();

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setResendCooldown((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const goToUserHome = async (userId: string) => {
    const rolePath = await getAuthLandingPath(userId);
    const returnPath = getSafeReturnPath((location.state as { from?: unknown } | null)?.from);
    navigate(rolePath !== '/' ? rolePath : returnPath, { replace: true });
  };

  const startOtpVerification = (purpose: OtpPurpose) => {
    setOtpPurpose(purpose);
    setOtp('');
    setStep('verify');
    setVerificationRequired(false);
    setNotice('');
    setResendCooldown(EMAIL_RESEND_COOLDOWN_SECONDS);
  };

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setNotice('');
    setVerificationRequired(false);
    if (!emailValue) {
      setErrorMessage('Enter a valid email address.');
      return;
    }
    if (isSignup && password.length < 8) {
      setErrorMessage('Choose a password with at least 8 characters.');
      return;
    }
    if (isSignup && name.trim().length < 2) {
      setErrorMessage('Enter your full name.');
      return;
    }
    if (isSignup && !/^[6-9]\d{9}$/.test(phone.replace(/\D/g, ''))) {
      setErrorMessage('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    setLoading(true);
    try {
      if (isSignup) {
        const digits = phone.replace(/\D/g, '');
        const { data, error } = await supabase.auth.signUp({
          email: emailValue,
          password,
          options: {
            data: { full_name: name.trim(), phone: `+91${digits}` },
            emailRedirectTo: CALLBACK_URL,
          },
        });
        if (error) throw error;
        if (data.user?.identities?.length === 0) {
          setErrorMessage('We could not create an account with that email. Try signing in or resetting your password.');
          return;
        }
        if (data.session?.user) {
          await goToUserHome(data.session.user.id);
          return;
        }
        startOtpVerification('signup');
        setNotice(`We sent a confirmation email to ${emailValue}. Enter the code to verify your account.`);
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailValue,
        password,
      });
      if (error) {
        if ('code' in error && error.code === 'email_not_confirmed') {
          setVerificationRequired(true);
          setErrorMessage('Your email address has not been verified yet.');
          return;
        }
        throw error;
      }
      if (!data.user) throw new Error('Sign-in completed without a user session. Please try again.');
      await goToUserHome(data.user.id);
    } catch (error) {
      setErrorMessage(messageForAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const sendSignInCode = async () => {
    if (resendCooldown > 0 || loading) return;
    setErrorMessage('');
    setNotice('');
    if (!emailValue) {
      setErrorMessage('Enter your email address first so we know where to send the code.');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: emailValue,
        options: { shouldCreateUser: false, emailRedirectTo: CALLBACK_URL },
      });
      if (error) throw error;
      startOtpVerification('email');
      setNotice(`A one-time sign-in code was sent to ${emailValue}.`);
    } catch (error) {
      if (isRateLimitError(error)) setResendCooldown(EMAIL_RESEND_COOLDOWN_SECONDS);
      setErrorMessage(messageForAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    const code = otp.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) {
      setErrorMessage('Enter the 6-digit code from your email.');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: emailValue,
        token: code,
        type: otpPurpose,
      });
      if (error) throw error;
      if (!data.user) throw new Error('The code was accepted but no user session was returned. Please sign in.');
      await goToUserHome(data.user.id);
    } catch (error) {
      setErrorMessage(messageForAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  const resendCode = async (purpose = otpPurpose) => {
    if (resendCooldown > 0 || loading) return;
    setErrorMessage('');
    setNotice('');
    setLoading(true);
    try {
      if (purpose === 'signup') {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: emailValue,
          options: { emailRedirectTo: CALLBACK_URL },
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithOtp({
          email: emailValue,
          options: { shouldCreateUser: false, emailRedirectTo: CALLBACK_URL },
        });
        if (error) throw error;
      }
      setOtpPurpose(purpose);
      setOtp('');
      setStep('verify');
      setResendCooldown(EMAIL_RESEND_COOLDOWN_SECONDS);
      setNotice(`A new code was sent to ${emailValue}. Use the newest message.`);
    } catch (error) {
      if (isRateLimitError(error)) {
        setResendCooldown(EMAIL_RESEND_COOLDOWN_SECONDS);
        setErrorMessage('Email requests are limited for security. You can still use your current code; wait one minute before requesting another.');
      } else {
        setErrorMessage(messageForAuthError(error));
      }
    } finally {
      setLoading(false);
    }
  };

  const requestPasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage('');
    setNotice('');
    if (!emailValue) {
      setErrorMessage('Enter the email address on your account.');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(emailValue, {
        redirectTo: CALLBACK_URL,
      });
      if (error) throw error;
      setNotice('If an account exists for that email, a secure password-reset link is on its way.');
    } catch (error) {
      setErrorMessage(messageForAuthError(error));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative isolate overflow-hidden bg-[#f7f8f3] px-4 py-10 sm:px-6 lg:py-16">
      <div className="pointer-events-none absolute -left-32 top-20 -z-10 h-80 w-80 rounded-full bg-lime-200/50 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-0 -z-10 h-96 w-96 rounded-full bg-emerald-100/70 blur-3xl" />
      <div className="mx-auto grid min-h-[620px] max-w-6xl overflow-hidden rounded-[2rem] bg-white shadow-[0_24px_80px_-32px_rgba(27,61,34,0.28)] ring-1 ring-emerald-950/5 lg:grid-cols-[1.05fr_0.95fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#173d2b] p-10 text-white lg:flex xl:p-14">
          <div className="absolute -right-24 -top-20 h-80 w-80 rounded-full border border-white/10" />
          <div className="absolute -right-10 -top-6 h-52 w-52 rounded-full border border-white/10" />
          <div className="absolute -bottom-36 -left-24 h-96 w-96 rounded-full bg-emerald-400/10 blur-2xl" />
          <div className="relative">
            <BrandLogo variant="wordmark" href="/" className="h-14 w-44" imageClassName="h-full w-full object-contain object-left" />
            <div className="mt-24 max-w-md">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-emerald-50">
                <UtensilsCrossed className="h-3.5 w-3.5" />
                Fresh essentials, right around the corner
              </span>
              <h2 className="mt-6 text-4xl font-semibold leading-tight tracking-tight xl:text-5xl">
                Your local shop, made a little easier.
              </h2>
              <p className="mt-5 max-w-sm text-sm leading-6 text-emerald-50/75">
                Sign in to keep your addresses, follow orders, and get everyday essentials delivered across Jainamore.
              </p>
            </div>
          </div>
          <div className="relative grid grid-cols-3 gap-3">
            {[
              { icon: ShieldCheck, title: 'Private by design', detail: 'Secure Supabase sign-in' },
              { icon: Truck, title: 'Local delivery', detail: 'Within the service area' },
              { icon: CheckCircle2, title: 'Order updates', detail: 'Track from your account' },
            ].map(({ icon: Icon, title, detail }) => (
              <div key={title} className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
                <Icon className="h-4 w-4 text-lime-200" />
                <p className="mt-3 text-xs font-semibold">{title}</p>
                <p className="mt-1 text-[10px] leading-4 text-emerald-50/60">{detail}</p>
              </div>
            ))}
          </div>
        </aside>

        <section className="flex items-center justify-center px-5 py-9 sm:px-10 lg:px-12 xl:px-16">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-md"
          >
            <div className="mb-8 text-center lg:hidden">
              <BrandLogo variant="wordmark" href="/" className="mx-auto h-16 w-48" imageClassName="h-full w-full object-contain" />
            </div>

            {step === 'verify' ? (
              <>
                <button type="button" onClick={() => { setStep('form'); setErrorMessage(''); setNotice(''); }} className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900">
                  <ArrowLeft className="h-4 w-4" /> {otpPurpose === 'signup' ? 'Back to create account' : 'Back to sign in'}
                </button>
                <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                  {otpPurpose === 'signup' ? <ShieldCheck className="h-7 w-7" /> : <KeyRound className="h-7 w-7" />}
                </div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
                  {otpPurpose === 'signup' ? 'Verify your email' : 'Passwordless sign-in'}
                </p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight text-gray-950">Check your inbox</h1>
                <p className="mt-3 text-sm leading-6 text-gray-500">
                  Enter the 6-digit code sent to <span className="font-semibold text-gray-800">{emailValue}</span>. Check spam or promotions if it is missing.
                </p>
                <p className="mt-2 text-xs leading-5 text-gray-500">
                  Your current code works immediately. The one-minute timer only limits sending another email.
                </p>
                <form onSubmit={verifyCode} className="mt-7 space-y-5">
                  <label htmlFor="email-otp" className="block text-sm font-medium text-gray-700">Email verification code</label>
                  <input
                    id="email-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={otp}
                    onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    aria-label="6-digit email verification code"
                    required
                    className="w-full rounded-2xl border border-gray-200 bg-gray-50 px-4 py-4 text-center font-mono text-2xl tracking-[0.5em] outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-100"
                  />
                  {notice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-5 text-emerald-800">{notice}</p>}
                  {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">{errorMessage}</p>}
                  <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">
                    {loading ? 'Verifying code…' : 'Verify and continue'} <ArrowRight className="h-4 w-4" />
                  </button>
                  <div className="flex flex-col items-center gap-2 text-sm text-gray-500 sm:flex-row sm:justify-between">
                    <span>Didn’t receive the email?</span>
                    <button type="button" disabled={loading || resendCooldown > 0} onClick={() => void resendCode()} className="font-semibold text-emerald-700 hover:text-emerald-900 disabled:cursor-not-allowed disabled:text-gray-400">
                      {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Send a new code'}
                    </button>
                  </div>
                </form>
              </>
            ) : step === 'forgot' ? (
              <>
                <button type="button" onClick={() => { setStep('form'); setNotice(''); setErrorMessage(''); }} className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-gray-500 hover:text-gray-900">
                  <ArrowLeft className="h-4 w-4" /> Back to sign in
                </button>
                <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><Lock className="h-7 w-7" /></div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Account recovery</p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight text-gray-950">Reset your password</h1>
                <p className="mt-3 text-sm leading-6 text-gray-500">Enter the email address linked to your account. We’ll send a secure reset link.</p>
                <form onSubmit={requestPasswordReset} className="mt-7 space-y-5">
                  <label htmlFor="recovery-email" className="block text-sm font-medium text-gray-700">Email address</label>
                  <input id="recovery-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-gray-200 px-4 py-3.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" />
                  {notice && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-5 text-emerald-800">{notice}</p>}
                  {errorMessage && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">{errorMessage}</p>}
                  <button type="submit" disabled={loading} className="w-full rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60">{loading ? 'Sending secure link…' : 'Send password reset link'}</button>
                </form>
              </>
            ) : (
              <>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
                  {isSignup ? 'Join your neighborhood store' : 'Welcome back'}
                </p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight text-gray-950">
                  {isSignup ? 'Create your account' : 'Sign in to your account'}
                </h1>
                <p className="mt-3 text-sm leading-6 text-gray-500">
                  {isSignup
                    ? 'A quick email verification keeps your account and order updates secure.'
                    : 'Access saved addresses, order history, and delivery updates.'}
                </p>
                {notice && <p role="status" className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm leading-5 text-emerald-800">{notice}</p>}
                {errorMessage && (
                  <div role="alert" className="mt-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">
                    {errorMessage}
                    {verificationRequired && (
                      <button type="button" disabled={loading || resendCooldown > 0} onClick={() => void resendCode('signup')} className="mt-2 block font-semibold underline underline-offset-2 disabled:opacity-60">
                        {resendCooldown > 0 ? `Send an email verification code in ${resendCooldown}s` : 'Send an email verification code'}
                      </button>
                    )}
                  </div>
                )}
                <form onSubmit={submitForm} className="mt-7 space-y-4">
                  {isSignup && (
                    <>
                      <div>
                        <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium text-gray-700">Full name</label>
                        <div className="relative">
                          <User className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                          <input id="auth-name" type="text" autoComplete="name" minLength={2} maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="auth-phone" className="mb-1.5 block text-sm font-medium text-gray-700">Mobile number</label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">+91</span>
                          <input id="auth-phone" type="tel" autoComplete="tel-national" inputMode="numeric" pattern="[6-9][0-9]{9}" maxLength={10} required value={phone} onChange={(event) => {
                            const digits = event.target.value.replace(/\D/g, '');
                            setPhone((digits.length > 10 && digits.startsWith('91') ? digits.slice(2) : digits).slice(0, 10));
                          }} placeholder="10-digit mobile number" className="w-full rounded-xl border border-gray-200 py-3 pl-12 pr-4 text-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" />
                        </div>
                      </div>
                    </>
                  )}
                  <div>
                    <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-gray-700">Email address</label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" />
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label htmlFor="auth-password" className="text-sm font-medium text-gray-700">Password</label>
                      {!isSignup && <button type="button" onClick={() => { setStep('forgot'); setErrorMessage(''); setNotice(''); }} className="text-xs font-semibold text-emerald-700 hover:text-emerald-900">Forgot password?</button>}
                    </div>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                      <input id="auth-password" type={showPassword ? 'text' : 'password'} autoComplete={isSignup ? 'new-password' : 'current-password'} minLength={isSignup ? 8 : undefined} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'} className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-12 text-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100" />
                      <button type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700">
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {isSignup && <p className="mt-1.5 text-xs text-gray-400">Use at least 8 characters. Avoid reusing a password from another site.</p>}
                  </div>
                  <button type="submit" disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60">
                    {loading ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'} <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
                {!isSignup && (
                  <div className="mt-4">
                    <div className="relative my-4"><div className="absolute inset-0 flex items-center"><span className="w-full border-t border-gray-100" /></div><div className="relative flex justify-center"><span className="bg-white px-3 text-xs text-gray-400">OR</span></div></div>
                    <button type="button" disabled={loading || resendCooldown > 0} onClick={() => void sendSignInCode()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 px-5 py-3 text-sm font-semibold text-gray-700 transition hover:border-emerald-300 hover:bg-emerald-50/50 disabled:cursor-not-allowed disabled:opacity-60">
                      <KeyRound className="h-4 w-4 text-emerald-700" /> {resendCooldown > 0 ? `Email code available in ${resendCooldown}s` : 'Sign in with an email code'}
                    </button>
                    {resendCooldown > 0 && <p className="text-center text-xs text-gray-500">Password sign-in is still available; this timer only applies to email codes.</p>}
                  </div>
                )}
                <p className="mt-7 text-center text-sm text-gray-500">
                  {isSignup ? 'Already have an account?' : 'New to Cake n Gifts?'}{' '}
                  <Link to={isSignup ? '/login' : '/signup'} state={location.state} className="font-semibold text-emerald-700 hover:text-emerald-900">
                    {isSignup ? 'Sign in' : 'Create an account'}
                  </Link>
                </p>
                <p className="mt-5 text-center text-xs leading-5 text-gray-400">
                  By continuing, you agree to our <Link to="/terms" className="underline underline-offset-2 hover:text-gray-600">Terms</Link> and <Link to="/privacy" className="underline underline-offset-2 hover:text-gray-600">Privacy Policy</Link>.
                </p>
              </>
            )}
          </motion.div>
        </section>
      </div>
    </div>
  );
}
