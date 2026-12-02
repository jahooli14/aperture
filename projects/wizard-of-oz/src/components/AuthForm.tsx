import { useState } from 'react';
import { motion } from 'framer-motion';
import { useAuthStore } from '../stores/useAuthStore';

export function AuthForm() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const { signIn, verifyOtp } = useAuthStore();

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await signIn(email);
      setShowOtpInput(true);
      setResendCooldown(60); // 60-second cooldown

      // Countdown timer
      const interval = setInterval(() => {
        setResendCooldown((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send code');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await verifyOtp(email, otp.trim());
      // User is now authenticated - App.tsx will handle navigation
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code. Please try again.');
      setOtp(''); // Clear the input on error
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;

    setLoading(true);
    setError('');
    setOtp('');

    try {
      await signIn(email);
      setResendCooldown(60);

      const interval = setInterval(() => {
        setResendCooldown((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend code');
    } finally {
      setLoading(false);
    }
  };

  // OTP Verification Screen
  if (showOtpInput) {
    return (
      <div className="fixed inset-0 overflow-y-auto bg-gradient-to-b from-linen-50 via-[#FBF5EC] to-linen-100 min-h-screen flex items-center justify-center p-4 sm:p-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="w-full max-w-md my-auto"
        >
          <div className="text-center mb-8">
            <img
              src="/pupils-logo.svg"
              alt="Pupils"
              className="w-16 h-16 mx-auto mb-3.5 rounded-2xl shadow-soft"
            />
            <h1 className="font-serif text-4xl font-semibold text-ink-900 mb-2 tracking-tight">
              Pupils
            </h1>
            <p className="text-ink-500 text-sm sm:text-base">
              One aligned portrait a day. Watch them grow.
            </p>
          </div>

          <div className="bg-white rounded-3xl border border-linen-200/80 shadow-elevated p-7 sm:p-9">
            <h2 className="font-serif text-2xl font-semibold text-ink-900 mb-2 text-center">
              Check your email
            </h2>
            <p className="text-ink-500 mb-6 text-center text-sm leading-relaxed">
              We sent a 6-digit code to
              <br />
              <strong className="text-ink-900 font-semibold">{email}</strong>
            </p>

            <form onSubmit={handleVerifyOtp}>
              <div className="mb-6">
                <label htmlFor="otp" className="block text-sm font-medium text-ink-700 mb-2">
                  Enter code
                </label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  required
                  autoFocus
                  style={{ touchAction: 'manipulation' }}
                  className="w-full px-4 py-3.5 text-center text-2xl font-mono tracking-[0.35em] tabular-nums text-ink-900 placeholder:text-ink-400/60 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-200 transition-all"
                />
                <p className="text-xs text-ink-400 mt-2.5 text-center">
                  Your device may auto-fill the code from your email
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3.5 bg-red-50/90 border border-red-200 rounded-xl text-red-700 text-sm">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white font-semibold py-3.5 px-4 rounded-xl shadow-warm transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none mb-4 min-h-[48px]"
              >
                {loading ? 'Verifying...' : 'Verify Code'}
              </button>

              <div className="text-center">
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendCooldown > 0 || loading}
                  className="min-h-[44px] px-4 text-sm font-medium text-primary-600 hover:text-primary-700 active:text-primary-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors tabular-nums"
                >
                  {resendCooldown > 0
                    ? `Resend code in ${resendCooldown}s`
                    : 'Resend code'}
                </button>
              </div>

              <div className="mt-2 pt-4 border-t border-linen-200/70 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setShowOtpInput(false);
                    setOtp('');
                    setError('');
                  }}
                  className="min-h-[44px] px-4 text-sm text-ink-500 hover:text-ink-900 active:text-ink-700 transition-colors"
                >
                  ← Use different email
                </button>
              </div>
            </form>
          </div>
        </motion.div>
      </div>
    );
  }

  // Email Input Screen
  return (
    <div className="fixed inset-0 overflow-y-auto bg-gradient-to-b from-linen-50 via-[#FBF5EC] to-linen-100 min-h-screen flex items-center justify-center p-4 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="w-full max-w-md my-auto"
      >
        <div className="text-center mb-8">
          <img
            src="/pupils-logo.svg"
            alt="Pupils"
            className="w-16 h-16 mx-auto mb-3.5 rounded-2xl shadow-soft"
          />
          <h1 className="font-serif text-4xl font-semibold text-ink-900 mb-2 tracking-tight">
            Pupils
          </h1>
          <p className="text-ink-500 text-sm sm:text-base">
            One aligned portrait a day. Watch them grow.
          </p>
        </div>

        <form
          onSubmit={handleSendOtp}
          className="bg-white rounded-3xl border border-linen-200/80 shadow-elevated p-7 sm:p-9"
        >
          <div className="mb-6">
            <label htmlFor="email" className="block text-sm font-medium text-ink-700 mb-2">
              Email address
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              style={{ touchAction: 'manipulation' }}
              className="w-full px-4 py-3 text-ink-900 placeholder:text-ink-400 border border-linen-200 bg-linen-50/50 rounded-xl focus:bg-white focus:outline-none focus:border-primary-400 focus:ring-2 focus:ring-primary-200 transition-all"
              placeholder="you@example.com"
            />
          </div>

          {error && (
            <div className="mb-4 p-3.5 bg-red-50/90 border border-red-200 rounded-xl text-red-700 text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-primary-600 hover:bg-primary-700 active:bg-primary-800 text-white font-semibold py-3.5 px-4 rounded-xl shadow-warm transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none min-h-[48px]"
          >
            {loading ? 'Sending...' : 'Send login code'}
          </button>

          <div className="mt-5 p-3.5 bg-linen-50 border border-linen-200/80 rounded-2xl">
            <p className="text-xs text-ink-500 text-center leading-relaxed">
              We'll send a 6-digit code to your inbox that you can enter right here — no password needed.
            </p>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
