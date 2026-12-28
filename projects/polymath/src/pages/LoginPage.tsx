import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Mail, ArrowRight, ChevronLeft, Loader2, CheckCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuthContext } from '../contexts/AuthContext'
import { friendlyAuthError } from '../lib/authErrors'

type Step = 'initial' | 'otp-sent' | 'success'

// Whitelist of paths we'll honour in `?next=` to avoid open-redirect bugs.
// Add to this list as more flows need a post-login bounce target.
const SAFE_NEXT_PATHS = new Set<string>(['/onboarding'])

function safeNextFrom(searchParams: URLSearchParams): string {
  const raw = searchParams.get('next')
  if (!raw) return '/'
  // Same-origin only, no protocol/host. Strip query/hash too.
  if (!raw.startsWith('/') || raw.startsWith('//')) return '/'
  const path = raw.split(/[?#]/)[0]
  return SAFE_NEXT_PATHS.has(path) ? path : '/'
}

const RESEND_SECONDS = 30

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const next = safeNextFrom(searchParams)
  const { isAuthenticated, loading: authLoading } = useAuthContext()
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [step, setStep] = useState<Step>('initial')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [resent, setResent] = useState(false)
  const verifying = useRef(false)

  // Counts the resend wait down once a second.
  useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => window.clearTimeout(id)
  }, [cooldown])

  // If the user is already signed in, don't let them sit on /login — that's
  // how you accidentally re-trigger OAuth and end up with a stale state. Bounce
  // them to their intended destination (or home) as soon as auth resolves.
  useEffect(() => {
    if (!authLoading && isAuthenticated && step !== 'success') {
      navigate(next, { replace: true })
    }
  }, [authLoading, isAuthenticated, next, navigate, step])

  const handleGoogleLogin = async () => {
    setLoading(true)
    setError(null)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          // Bounce back to wherever we were trying to go (whitelisted), not
          // always /. Lets the onboarding gate hand the user back to the
          // chat after sign-in.
          redirectTo: `${window.location.origin}${next}`,
        },
      })
      if (error) {
        setError(friendlyAuthError(error.message, 'google'))
        setLoading(false)
      }
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : undefined, 'google'))
      setLoading(false)
    }
  }

  const sendCode = async (): Promise<boolean> => {
    setLoading(true)
    setError(null)
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { shouldCreateUser: true },
      })
      if (error) { setError(friendlyAuthError(error.message, 'send')); return false }
      setCooldown(RESEND_SECONDS)
      return true
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : undefined, 'send'))
      return false
    } finally {
      setLoading(false)
    }
  }

  const handleEmailOTP = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    if (await sendCode()) setStep('otp-sent')
  }

  const handleResend = async () => {
    if (cooldown > 0 || loading) return
    setOtp('')
    if (await sendCode()) setResent(true)
  }

  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (navTimerRef.current) clearTimeout(navTimerRef.current)
  }, [])

  const verifyCode = useCallback(async (code: string) => {
    if (verifying.current) return
    verifying.current = true
    setLoading(true)
    setError(null)
    try {
      const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: 'email' })
      if (error) {
        setError(friendlyAuthError(error.message, 'verify'))
        setOtp('')
        setLoading(false)
      } else {
        setStep('success')
        if (navTimerRef.current) clearTimeout(navTimerRef.current)
        navTimerRef.current = setTimeout(() => navigate(next, { replace: true }), 1200)
      }
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : undefined, 'verify'))
      setLoading(false)
    } finally {
      verifying.current = false
    }
  }, [email, navigate, next])

  const handleVerifyOTP = (e: React.FormEvent) => {
    e.preventDefault()
    if (otp.length === 6) void verifyCode(otp)
  }

  // The sixth digit sends it: nobody should have to find a button after
  // pasting or auto-filling a code.
  useEffect(() => {
    if (step === 'otp-sent' && otp.length === 6) void verifyCode(otp)
  }, [otp, step, verifyCode])

  // The lit button when it can be pressed; disabled styling via .solid-button:disabled.
  // Never faded with opacity: faded text on pastel is what failed contrast.
  const ready = (on: boolean): React.CSSProperties => on && !loading
    ? { background: 'var(--peach)', color: '#11152a', border: '1.5px solid #11152a' }
    : {}

  return (
    <div
      data-no-dock
      className="min-h-[100dvh] flex flex-col items-center justify-center px-5 py-8 relative overflow-hidden"
      style={{ backgroundColor: 'var(--brand-bg)' }}
    >
      <div className="fixed top-4 left-5 z-10" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <Link to="/" className="nav-pill min-h-[38px] px-3.5 text-[13px]" aria-label="Back to Theseus">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Back
        </Link>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-sm"
      >
        {/* Brand mark */}
        <div className="mb-9 flex flex-col items-center gap-2.5 text-center">
          <img
            src="/favicon.svg"
            alt="Theseus"
            className="w-12 h-12 rounded-2xl"
            style={{ border: '1.5px solid var(--ink)', boxShadow: '2px 2px 0 rgba(17, 21, 42, 0.22)' }}
          />
          <h1
            className="aperture-header text-xl"
            style={{
              color: 'var(--txt)',
              letterSpacing: '-0.02em',
            }}
          >
            Theseus
          </h1>
        </div>

        <AnimatePresence mode="wait">
          {step === 'success' ? (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center gap-4 py-12"
            >
              <CheckCircle className="h-10 w-10" style={{ color: 'rgb(var(--brand-primary-rgb))' }} />
              <p
                className="text-2xl"
                style={{
                  fontFamily: 'var(--brand-font-display)',
                  fontWeight: 500,
                  color: 'var(--brand-text-primary)',
                  letterSpacing: '-0.018em',
                }}
              >
                Welcome in.
              </p>
            </motion.div>
          ) : step === 'otp-sent' ? (
            <motion.div
              key="otp"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <h2
                className="mb-3"
                style={{
                  fontFamily: 'var(--brand-font-display)',
                  fontWeight: 500,
                  fontSize: '2rem',
                  letterSpacing: '-0.022em',
                  color: 'var(--brand-text-primary)',
                  lineHeight: 1.1,
                }}
              >
                Check your email.
              </h2>
              <p
                className="mb-8 text-[15px] leading-relaxed"
                style={{ color: 'var(--brand-text-secondary)' }}
              >
                We sent a six-digit code to <span className="font-semibold" style={{ color: 'var(--txt)', fontStyle: 'normal' }}>{email}</span>.
              </p>
              <form onSubmit={handleVerifyOTP} className="flex flex-col gap-4">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  name="code"
                  aria-label="Six-digit code"
                  placeholder="6-digit code"
                  value={otp}
                  onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full px-5 py-4 rounded-2xl text-center text-xl tracking-[0.14em] outline-none transition-all min-h-[56px]"
                  style={{
                    background: 'var(--raised)',
                    color: 'var(--txt)',
                    border: '1.5px solid var(--edge-bold)',
                    fontFamily: 'var(--brand-font-body)',
                    fontWeight: 500,
                    caretColor: 'rgb(var(--brand-primary-rgb))',
                  }}
                  onFocus={e => { e.currentTarget.style.borderColor = 'rgb(var(--brand-primary-rgb))' }}
                  onBlur={e => { e.currentTarget.style.borderColor = 'var(--edge-bold)' }}
                  autoFocus
                />
                {error && (
                  <p role="alert" className="text-[13px] text-center" style={{ color: 'rgb(var(--color-error-rgb))' }}>{error}</p>
                )}
                <button
                  type="submit"
                  disabled={loading || otp.length < 6}
                  className="solid-button w-full min-h-[52px] rounded-2xl text-[15px]"
                  style={ready(otp.length === 6)}
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
                    <>Verify <ArrowRight className="h-4 w-4" /></>
                  )}
                </button>
                <div className="flex items-center justify-center gap-5">
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={cooldown > 0 || loading}
                    className={`text-[13px] min-h-[44px] font-medium ${cooldown > 0 ? '' : 'underline underline-offset-2'}`}
                    style={{ color: cooldown > 0 ? 'var(--mut)' : 'var(--txt)' }}
                  >
                    {cooldown > 0 ? `Send again in ${cooldown}s` : resent ? 'Sent. Send another' : 'Send a new code'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setStep('initial'); setOtp(''); setError(null); setResent(false) }}
                    className="text-[13px] min-h-[44px]"
                    style={{ color: 'var(--mut)' }}
                  >
                    Use a different email
                  </button>
                </div>
              </form>
            </motion.div>
          ) : (
            <motion.div
              key="initial"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <h2
                className="mb-2.5"
                style={{
                  fontFamily: 'var(--brand-font-display)',
                  fontWeight: 600,
                  fontSize: '2.05rem',
                  letterSpacing: '-0.022em',
                  color: 'var(--brand-text-primary)',
                  lineHeight: 1.08,
                }}
              >
                Start or pick up your thread.
              </h2>
              <p
                className="mb-8 text-[15px] leading-relaxed"
                style={{ color: 'var(--brand-text-secondary)' }}
              >
                Enter your email for a six-digit code — works for new and existing accounts, no password needed.
              </p>

              {/* Email OTP — primary path */}
              <form onSubmit={handleEmailOTP} className="flex flex-col gap-3 mb-5">
                <div
                  className="flex items-center gap-3 px-5 py-3.5 rounded-2xl transition-colors min-h-[52px]"
                  style={{
                    background: 'var(--raised)',
                    border: '1.5px solid var(--edge-bold)',
                  }}
                >
                  <Mail className="h-4 w-4 flex-shrink-0" style={{ color: 'var(--mut)' }} />
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    aria-label="Email"
                    placeholder="your@email.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="flex-1 bg-transparent outline-none text-[15px]"
                    style={{
                      color: 'var(--txt)',
                      caretColor: 'rgb(var(--brand-primary-rgb))',
                    }}
                  />
                </div>
                {error && (
                  <p role="alert" className="text-[13px]" style={{ color: 'rgb(var(--color-error-rgb))' }}>{error}</p>
                )}
                <button
                  type="submit"
                  disabled={loading || !email.trim()}
                  className="solid-button w-full min-h-[52px] rounded-2xl text-[15px]"
                  style={ready(!!email.trim())}
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : (
                    <>Continue with email code <ArrowRight className="h-4 w-4" /></>
                  )}
                </button>
              </form>

              {/* Divider */}
              <div className="flex items-center gap-3 mb-5">
                <div className="flex-1 h-px" style={{ background: 'var(--edge)' }} />
                <span
                  className="text-[11px] uppercase tracking-[0.14em]"
                  style={{ color: 'var(--mut)' }}
                >
                  or
                </span>
                <div className="flex-1 h-px" style={{ background: 'var(--edge)' }} />
              </div>

              {/* Google — secondary, lower weight */}
              <button
                onClick={handleGoogleLogin}
                disabled={loading}
                className="soft-button w-full min-h-[52px] rounded-2xl text-[14px]"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <svg className="h-4 w-4 flex-shrink-0" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                )}
                Continue with Google
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
