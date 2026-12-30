'use client';

import { 
  User, 
  Lock, 
  Eye, 
  EyeOff, 
  ArrowRight, 
  Store,
  Wifi,
  Barcode,
  BookOpen,
  CheckCircle2,
  ShieldCheck
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/contexts/auth-context';

const PLATFORM_ACCOUNT_EMAILS = new Set([
  'talhakhaliddhariwal@gmail.com',
  'talhadhariwal4@gmail.com',
  'account.manager@dharix.com',
]);

function isPlatformEmail(raw: string): boolean {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return false;
  if (PLATFORM_ACCOUNT_EMAILS.has(normalized)) return true;
  if (normalized.startsWith('account.manager@') || normalized.startsWith('superadmin@')) return true;
  return false;
}

export default function LoginPage() {
  const [loginMode, setLoginMode] = useState<'store' | 'platform'>('store');
  const [storeName, setStoreName] = useState('');
  const [storeNameError, setStoreNameError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [rememberMe, setRememberMe] = useState(true);
  const [offlineMode, setOfflineMode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<{
    challengeToken: string;
    defaultMethod: 'AUTHENTICATOR_APP' | 'EMAIL_OTP';
    availableMethods: Array<'AUTHENTICATOR_APP' | 'EMAIL_OTP' | 'RECOVERY_CODE'>;
    channel: 'EMAIL' | 'SMS_WHATSAPP' | 'TOTP';
    maskedEmail: string;
    method: string;
    hasTotp: boolean;
    emailSent: boolean;
    expiresInSeconds: number;
    deliveryMode?: string;
  } | null>(null);
  const [active2faMethod, setActive2faMethod] = useState<'AUTHENTICATOR_APP' | 'EMAIL_OTP' | 'RECOVERY_CODE'>('EMAIL_OTP');
  const [isSendingEmailOtp, setIsSendingEmailOtp] = useState(false);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(300);
  const [otpTimerEpoch, setOtpTimerEpoch] = useState(0);
  const [otpCode, setOtpCode] = useState('');
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [sessionReplacedNotice, setSessionReplacedNotice] = useState(false);
  const [ipMismatchNotice, setIpMismatchNotice] = useState(false);
  const { login } = useAuth();
  const router = useRouter();

  const isPlatformLogin = loginMode === 'platform' || isPlatformEmail(email);

  useEffect(() => {
    if (isPlatformLogin) {
      if (storeName) setStoreName('');
      if (storeNameError) setStoreNameError(null);
    }
  }, [isPlatformLogin, storeName, storeNameError]);

  useEffect(() => {
    // Guard against browser password managers accidentally autofilling an email into Store Name
    if (storeName.includes('@')) {
      if (!email) setEmail(storeName.trim());
      setStoreName('');
    }
  }, [storeName, email]);

  // Live 5-minute countdown timer for Email OTP verification step (only active once an email OTP is sent)
  useEffect(() => {
    if (!twoFactorChallenge || !twoFactorChallenge.emailSent) return undefined;
    setOtpSecondsLeft(twoFactorChallenge.expiresInSeconds || 300);
    const interval = window.setInterval(() => {
      setOtpSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [twoFactorChallenge, otpTimerEpoch]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const reason = params.get('reason');
      if (reason === 'session_replaced') {
        setSessionReplacedNotice(true);
      } else if (reason === 'ip_mismatch') {
        setIpMismatchNotice(true);
      }
    }
  }, []);

  const completeSessionRedirect = (data: {
    accessToken: string;
    refreshToken: string;
    user: { isSuperAdmin?: boolean; isDharixManager?: boolean; storeRole?: string };
  }) => {
    login(data.accessToken, data.refreshToken, data.user as Parameters<typeof login>[2]);
    const targetRoute = data.user?.isSuperAdmin
      ? '/super-admin'
      : data.user?.isDharixManager
        ? '/manager-admin'
        : data.user?.storeRole === 'SALESPERSON'
          ? '/pos'
          : '/dashboard';
    router.push(targetRoute);
  };

  const handleLoginSubmit = async () => {
    setError(null);
    setStoreNameError(null);
    setIdentifierError(null);
    setPasswordError(null);
    setResendNotice(null);

    let hasClientError = false;
    if (!isPlatformLogin && !storeName.trim()) {
      setStoreNameError('Please enter your Store / Business Name.');
      hasClientError = true;
    }
    if (!email.trim()) {
      setIdentifierError(
        isPlatformLogin
          ? 'Please enter your Platform Admin or Dharix Manager email address.'
          : 'Please enter your Email, Phone number, or Store Staff ID (e.g. OWN-001, MGR-001, SLS-001).',
      );
      hasClientError = true;
    }
    if (!password) {
      setPasswordError('Please enter your password.');
      hasClientError = true;
    }
    if (hasClientError) {
      return;
    }

    setIsLoading(true);

    try {
      const payload: { email: string; password: string; businessName?: string } = {
        email: email.trim(),
        password,
      };
      if (!isPlatformLogin) {
        payload.businessName = storeName.trim();
      }

      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const msg =
          typeof data?.message === 'string'
            ? data.message
            : Array.isArray(data?.message)
              ? data.message.join(', ')
              : 'Invalid credentials. Please verify your email / Staff ID and password.';
        throw new Error(msg);
      }

      if ((data?.requiresTwoFactor || data?.requires2FA) && (data?.challengeToken || data?.challengeId)) {
        const hasLinkedTotp = Boolean(data.totpEnabled || data.hasTotp);
        const resolvedDefault: 'AUTHENTICATOR_APP' | 'EMAIL_OTP' =
          data.defaultMethod === 'AUTHENTICATOR_APP' || (hasLinkedTotp && data.channel === 'TOTP')
            ? 'AUTHENTICATOR_APP'
            : 'EMAIL_OTP';
        const resolvedAvailable: Array<'AUTHENTICATOR_APP' | 'EMAIL_OTP' | 'RECOVERY_CODE'> =
          Array.isArray(data.availableMethods) && data.availableMethods.length > 0
            ? data.availableMethods
            : hasLinkedTotp
              ? [resolvedDefault, resolvedDefault === 'AUTHENTICATOR_APP' ? 'EMAIL_OTP' : 'AUTHENTICATOR_APP', 'RECOVERY_CODE']
              : ['EMAIL_OTP', 'RECOVERY_CODE'];
        const emailAlreadySent =
          typeof data.emailSent === 'boolean' ? data.emailSent : resolvedDefault === 'EMAIL_OTP';
        const token = data.challengeToken || data.challengeId;

        setTwoFactorChallenge({
          challengeToken: token,
          defaultMethod: resolvedDefault,
          availableMethods: resolvedAvailable,
          channel: resolvedDefault === 'AUTHENTICATOR_APP' ? 'TOTP' : 'EMAIL',
          maskedEmail: data.maskedDestination || data.maskedEmail || 'your verified email',
          method: data.method || 'EMAIL_OTP',
          hasTotp: hasLinkedTotp,
          emailSent: emailAlreadySent,
          expiresInSeconds: Number(data.expiresInSeconds) || 300,
          deliveryMode: data.deliveryMode,
        });
        setActive2faMethod(resolvedDefault);
        setOtpCode('');
        if (emailAlreadySent) {
          setOtpTimerEpoch((prev) => prev + 1);
        }
        setResendNotice(null);
        return;
      }

      completeSessionRedirect(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please verify credentials.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorChallenge) return;
    setError(null);
    setIsLoading(true);
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: twoFactorChallenge.challengeToken,
          code: otpCode.trim(),
          method: active2faMethod,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const msg =
          typeof data?.message === 'string'
            ? data.message
            : Array.isArray(data?.message)
              ? data.message[0]
              : 'Invalid or expired 2FA code.';
        throw new Error(msg);
      }
      completeSessionRedirect(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '2FA verification failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async (switchToEmail = false) => {
    if (!twoFactorChallenge) return;
    setError(null);
    setResendNotice(null);
    setIsSendingEmailOtp(true);
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken: twoFactorChallenge.challengeToken }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.message || 'Could not send email verification code.');
      setTwoFactorChallenge((prev) =>
        prev
          ? {
              ...prev,
              channel: 'EMAIL',
              emailSent: true,
              maskedEmail: data?.maskedDestination || data?.maskedEmail || prev.maskedEmail,
              expiresInSeconds: Number(data?.expiresInSeconds) || 300,
              deliveryMode: data?.deliveryMode ?? prev.deliveryMode,
            }
          : prev,
      );
      if (switchToEmail) {
        setActive2faMethod('EMAIL_OTP');
      }
      setOtpCode('');
      setOtpSecondsLeft(Number(data?.expiresInSeconds) || 300);
      setOtpTimerEpoch((prev) => prev + 1);
      setResendNotice(
        switchToEmail
          ? `A 6-digit verification code has been sent to ${data?.maskedEmail || twoFactorChallenge.maskedEmail}.`
          : 'A new 6-digit verification code has been sent to your email.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send email verification code.');
    } finally {
      setIsSendingEmailOtp(false);
    }
  };

  const handleSwitch2faMethod = (next: 'AUTHENTICATOR_APP' | 'EMAIL_OTP' | 'RECOVERY_CODE') => {
    if (!twoFactorChallenge) return;
    setError(null);
    setOtpCode('');
    if (next === 'EMAIL_OTP' && !twoFactorChallenge.emailSent) {
      void handleResendOtp(true);
      return;
    }
    setActive2faMethod(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleLoginSubmit();
  };

  return (
    <div className="min-h-screen lg:h-screen lg:max-h-screen w-full flex items-center justify-center px-4 sm:px-8 lg:px-12 py-10 lg:py-3 bg-slate-50 dark:bg-[#070b14] text-slate-900 dark:text-slate-100 transition-colors duration-300 relative overflow-y-auto lg:overflow-hidden antialiased select-none">
      {/* Dharix Subtle Brand Glows (Deep Blue & Indigo) */}
      <div className="absolute top-[-10%] left-[-5%] w-[45rem] h-[45rem] bg-blue-500/10 dark:bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-5%] w-[45rem] h-[45rem] bg-blue-500/10 dark:bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />

      {/* Top right clean theme toggle button (no redundant text, comfortable margin from browser header) */}
      <div className="absolute top-7 right-8 sm:top-8 sm:right-12 z-30">
        <ThemeToggle className="h-10 w-10 rounded-2xl shadow-xs border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs hover:scale-105 transition-transform" />
      </div>

      {/* Main unified canvas container */}
      <div className="w-full max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center relative z-10">
        
        {/* =========================================================================
            LEFT COLUMN: Dharix Multi-Business Ecosystem & Digital Khata Showcase
           ========================================================================= */}
        <div className="lg:col-span-7 flex flex-col justify-center space-y-5 text-left order-2 lg:order-1">
          
          {/* Header & Value Proposition */}
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100/80 dark:bg-blue-950/70 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-bold">
              <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse"></span>
              <span>All-In-One Retail ERP &amp; Point of Sale</span>
            </div>

            <h1 className="text-3xl sm:text-4xl xl:text-5xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.14]">
              Run every retail business with{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-blue-600 to-blue-700 dark:from-blue-400 dark:via-blue-400 dark:to-sky-300">
                complete precision.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
              Designed for Pakistani retail — sub-second barcode checkout, multi-counter inventory synchronization, and a built-in <span className="font-semibold text-slate-900 dark:text-slate-200">Customer Udhaar Khata ledger</span>.
            </p>
          </div>

          {/* Interactive Dual-Panel Showcase: POS Counter + Digital Khata Book */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
            
            {/* 1. High-Speed Barcode POS Terminal Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-3.5 sm:p-4 shadow-sm backdrop-blur-xs space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-blue-50 dark:bg-blue-950/80 flex items-center justify-center text-blue-600 dark:text-blue-400">
                    <Barcode className="h-4 w-4" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">High-Speed POS</span>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                  Thermal 80mm
                </span>
              </div>

              {/* Scanned Items Sample */}
              <div className="space-y-1.5 text-xs sm:text-sm">
                <div className="flex justify-between items-center py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-850">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Pure Milk 1L</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">Rs. 290</span>
                </div>
                <div className="flex justify-between items-center py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-850">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Basmati Rice 5kg</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">Rs. 1,850</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center text-xs sm:text-sm">
                <span className="text-slate-600 font-medium">Bill Total</span>
                <span className="text-sm sm:text-base font-black text-blue-600 dark:text-blue-400 font-mono">Rs. 2,140 PKR</span>
              </div>
            </div>

            {/* 2. Customer Khata / Udhaar Digital Ledger Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 p-3.5 sm:p-4 shadow-sm backdrop-blur-xs space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-amber-50 dark:bg-amber-950/80 flex items-center justify-center text-amber-600 dark:text-amber-400">
                    <BookOpen className="h-4 w-4" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">Customer Khata</span>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  Udhaar Book
                </span>
              </div>

              <div className="space-y-1.5 text-xs sm:text-sm">
                <div className="p-2 sm:p-2.5 rounded-lg bg-amber-50/50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-slate-800 dark:text-slate-200 text-xs sm:text-sm">Tariq Mehmood</span>
                    <span className="text-xs text-slate-600">Regular</span>
                  </div>
                  <div className="flex justify-between items-center mt-1">
                    <span className="text-[13px] text-amber-700 dark:text-amber-400 font-medium">Khata Balance:</span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-xs sm:text-sm">Rs. 3,500</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center text-xs">
                <span className="text-slate-600">Auto SMS Receipts</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Audit Ready
                </span>
              </div>
            </div>

          </div>

          {/* Business Sectors Covered by Dharix */}
          <div className="space-y-2 pt-1 max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Built for all retail verticals in Pakistan:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                🛒 Supermarkets &amp; Marts
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                💊 Pharmacies &amp; Medical
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                👕 Apparel &amp; Footwear
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                ⚡ Mobile &amp; Electronics
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 shadow-2xs">
                🍞 Bakeries &amp; General Stores
              </span>
            </div>
          </div>

        </div>

        {/* =========================================================================
            RIGHT COLUMN: Clean, Elevated, Professional Login Card
           ========================================================================= */}
        <div className="lg:col-span-5 w-full max-w-md xl:max-w-lg mx-auto order-1 lg:order-2">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl shadow-slate-200/50 dark:shadow-none border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-4 transition-all duration-300">
            
            {/* Dharix Official Brand Identity Header */}
            <div className="flex flex-col items-center text-center space-y-1">
              <Link href="/" className="inline-flex items-center group">
                <DharixLogo
                  size="lg"
                  markClassName="shadow-md transition-transform duration-300 group-hover:scale-105"
                />
              </Link>
            </div>

            {/* Verified Credential Notice */}
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-[#EFF6FF] dark:bg-blue-950/30 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
              <span>
                Sign in with your verified <strong className="text-slate-900 dark:text-white">Email</strong>,{' '}
                <strong className="text-slate-900 dark:text-white">Phone</strong>, or{' '}
                <strong className="text-slate-900 dark:text-white">Store Staff ID</strong> (<code className="font-mono">OWN-001</code>, <code className="font-mono">MGR-001</code>, <code className="font-mono">SLS-001</code>).
              </span>
            </div>

            {/* IP Mismatch Security Alert */}
            {ipMismatchNotice && (
              <div
                className="flex items-start gap-2.5 p-3 text-xs font-semibold text-[#DC2626] dark:text-red-200 bg-[#FEF2F2] dark:bg-red-950/50 border border-red-300 dark:border-red-800 rounded-xl"
                data-testid="ip-mismatch-banner"
                role="alert"
              >
                <span className="shrink-0">🛡️</span>
                <span>
                  <strong>Session Ended:</strong> This account was accessed from a different IP address.
                </span>
              </div>
            )}

            {/* Session Replaced Security Alert */}
            {sessionReplacedNotice && (
              <div
                className="flex items-start gap-2.5 p-3 text-xs font-semibold text-[#DC2626] dark:text-red-200 bg-[#FEF2F2] dark:bg-red-950/50 border border-red-300 dark:border-red-800 rounded-xl"
                data-testid="session-replaced-banner"
                role="alert"
              >
                <span className="shrink-0">🔒</span>
                <span>
                  <strong>Session Ended:</strong> Your account was signed in from another browser or device. Each account can only be active in one browser at a time.
                </span>
              </div>
            )}

            {/* Error Alert */}
            {error && (
              <div className="flex items-start gap-2 p-2.5 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-xl">
                <span>⚠️</span>
                <span>{error}</span>
              </div>
            )}

            {/* Form or 2FA Step */}
            {twoFactorChallenge ? (
              <form onSubmit={handleVerifyOtpSubmit} className="space-y-3.5" data-testid="two-factor-form">
                <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-[#EFF6FF] dark:bg-blue-950/40 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-black text-[#0B1E3B] dark:text-blue-200 flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                      <span>
                        {active2faMethod === 'AUTHENTICATOR_APP'
                          ? 'Authenticator App Verification'
                          : active2faMethod === 'RECOVERY_CODE'
                            ? 'Emergency Recovery Code'
                            : 'Email Two-Factor Verification'}
                      </span>
                    </p>
                    {active2faMethod === 'EMAIL_OTP' && twoFactorChallenge.emailSent && (
                      <span
                        data-testid="otp-countdown-timer"
                        className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-black ${
                          otpSecondsLeft > 30
                            ? 'bg-white/90 dark:bg-slate-900 text-[#1D4ED8] border border-blue-200 dark:border-blue-800'
                            : 'bg-[#FEF2F2] text-[#DC2626] border border-red-300'
                        }`}
                      >
                        {otpSecondsLeft > 0
                          ? `${String(Math.floor(otpSecondsLeft / 60)).padStart(2, '0')}:${String(otpSecondsLeft % 60).padStart(2, '0')}`
                          : 'Expired'}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {active2faMethod === 'AUTHENTICATOR_APP' ? (
                      <>
                        Enter the 6-digit code from your <strong>Authenticator App</strong> (Google Authenticator, Authy, Microsoft Authenticator, or 1Password).
                      </>
                    ) : active2faMethod === 'RECOVERY_CODE' ? (
                      <>
                        Enter one of your unused <strong>Emergency Recovery Codes</strong> (format{' '}
                        <code className="font-mono font-bold">XXXX-XXXX</code>). Each recovery code works once.
                      </>
                    ) : (
                      <>
                        Enter the 6-digit code sent to <strong>{twoFactorChallenge.maskedEmail}</strong>.{' '}
                        <span className="font-semibold text-[#1D4ED8] dark:text-blue-300">
                          Valid for 5 minutes (single use).
                        </span>
                      </>
                    )}
                  </p>
                </div>

                {active2faMethod === 'EMAIL_OTP' && twoFactorChallenge.emailSent && otpSecondsLeft === 0 && (
                  <div
                    className="rounded-xl border border-amber-300 dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/30 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200"
                    data-testid="otp-expired-banner"
                  >
                    Verification code expired (valid for 5 minutes). Click <strong>Resend Email Code</strong> below to receive a fresh 6-digit code.
                  </div>
                )}

                {active2faMethod === 'EMAIL_OTP' &&
                  twoFactorChallenge.emailSent &&
                  twoFactorChallenge.deliveryMode === 'DEV_CONSOLE' && (
                    <div
                      className="rounded-xl border border-amber-300 dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
                      data-testid="dev-console-otp-banner"
                    >
                      Local Dev Mode: Check your <strong>API server terminal</strong> for the 6-digit OTP code.
                    </div>
                  )}

                {/* Single unified green confirmation banner (ONLY in Email OTP mode when an email was sent) */}
                {active2faMethod === 'EMAIL_OTP' &&
                  twoFactorChallenge.emailSent &&
                  (resendNotice ||
                    twoFactorChallenge.deliveryMode === 'RESEND' ||
                    twoFactorChallenge.deliveryMode === 'SMTP') && (
                    <div
                      className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-[#059669] dark:text-emerald-300 flex items-center gap-2"
                      data-testid="otp-confirmation-banner"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        {resendNotice || 'A 6-digit verification code has been sent to your email address (valid for 5 minutes).'}
                      </span>
                    </div>
                  )}

                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="otpCode">
                    {active2faMethod === 'AUTHENTICATOR_APP'
                      ? '6-Digit Authenticator App Code'
                      : active2faMethod === 'RECOVERY_CODE'
                        ? 'Emergency Recovery Code'
                        : '6-Digit Email Verification Code'}
                  </label>
                  <input
                    id="otpCode"
                    type="text"
                    inputMode={active2faMethod === 'RECOVERY_CODE' ? 'text' : 'numeric'}
                    autoComplete="one-time-code"
                    autoFocus
                    required
                    maxLength={active2faMethod === 'RECOVERY_CODE' ? 12 : 6}
                    value={otpCode}
                    onChange={(e) =>
                      setOtpCode(
                        active2faMethod === 'RECOVERY_CODE'
                          ? e.target.value.toUpperCase()
                          : e.target.value.replace(/\D/g, '').slice(0, 6),
                      )
                    }
                    placeholder={active2faMethod === 'RECOVERY_CODE' ? 'XXXX-XXXX' : '000000'}
                    disabled={isLoading || isSendingEmailOtp}
                    className="w-full h-12 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 text-center font-mono text-lg font-black tracking-[0.25em] text-slate-900 dark:text-white focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading || isSendingEmailOtp || otpCode.trim().length < 6}
                  className="w-full h-11 sm:h-12 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 text-white font-bold text-sm shadow-md transition-all disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{isLoading ? 'Verifying 2FA Code...' : 'Verify & Sign In'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                {/* Method Switcher Links Based on availableMethods */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-2.5 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {twoFactorChallenge.availableMethods.includes('AUTHENTICATOR_APP') &&
                      active2faMethod !== 'AUTHENTICATOR_APP' && (
                        <button
                          type="button"
                          data-testid="switch-to-totp-btn"
                          disabled={isSendingEmailOtp}
                          onClick={() => handleSwitch2faMethod('AUTHENTICATOR_APP')}
                          className="font-bold text-[#1D4ED8] dark:text-blue-400 hover:underline text-left"
                        >
                          Use Authenticator App instead
                        </button>
                      )}

                    {twoFactorChallenge.availableMethods.includes('EMAIL_OTP') &&
                      active2faMethod !== 'EMAIL_OTP' && (
                        <button
                          type="button"
                          data-testid="switch-to-email-otp-btn"
                          disabled={isSendingEmailOtp}
                          onClick={() => handleSwitch2faMethod('EMAIL_OTP')}
                          className="font-bold text-[#1D4ED8] dark:text-blue-400 hover:underline text-left disabled:opacity-60"
                        >
                          {isSendingEmailOtp
                            ? 'Sending 6-digit code to email...'
                            : 'Send 6-digit code to my email instead'}
                        </button>
                      )}

                    {active2faMethod === 'EMAIL_OTP' && (
                      <button
                        type="button"
                        onClick={() => void handleResendOtp(false)}
                        disabled={isSendingEmailOtp}
                        data-testid="resend-otp-btn"
                        className="font-bold text-[#1D4ED8] dark:text-blue-400 hover:underline disabled:opacity-60"
                      >
                        {isSendingEmailOtp ? 'Sending...' : 'Resend Email Code'}
                      </button>
                    )}

                    {twoFactorChallenge.availableMethods.includes('RECOVERY_CODE') &&
                      active2faMethod !== 'RECOVERY_CODE' && (
                        <button
                          type="button"
                          data-testid="toggle-totp-recovery-btn"
                          disabled={isSendingEmailOtp}
                          onClick={() => handleSwitch2faMethod('RECOVERY_CODE')}
                          className="font-semibold text-slate-700 hover:text-[#1D4ED8] dark:text-slate-300 underline-offset-2 hover:underline"
                        >
                          Use an Emergency Recovery Code
                        </button>
                      )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFactorChallenge(null);
                      setActive2faMethod('EMAIL_OTP');
                      setOtpCode('');
                      setError(null);
                      setResendNotice(null);
                    }}
                    className="font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </form>
            ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-3">
              {/* Field 1: Store / Business Name (REQUIRED for Store Account; hidden for Platform Admin) */}
              {!isPlatformLogin && (
                <div className="space-y-1" data-testid="store-name-field">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="storeName">
                    Store / Business Name <span className="text-[#DC2626]" aria-hidden="true">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
                      <Store className="h-4 w-4" />
                    </div>
                    <input
                      id="storeName"
                      name="dharix_store_branch_label"
                      type="text"
                      required
                      autoComplete="off"
                      value={storeName}
                      onChange={(e) => {
                        setStoreName(e.target.value);
                        if (storeNameError) setStoreNameError(null);
                      }}
                      placeholder="e.g. Super Mart - Islamabad"
                      disabled={isLoading}
                      aria-invalid={Boolean(storeNameError)}
                      className={`w-full h-11 pl-11 pr-4 rounded-xl border bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 placeholder:text-slate-600 dark:placeholder:text-slate-600 ${
                        storeNameError
                          ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-2 focus:ring-red-500/20'
                          : 'border-slate-300 dark:border-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20'
                      }`}
                    />
                  </div>
                  {storeNameError && (
                    <p
                      className="text-xs font-semibold text-[#DC2626]"
                      data-testid="store-name-error"
                      role="alert"
                    >
                      {storeNameError}
                    </p>
                  )}
                </div>
              )}

              {/* Field 2: Email, Phone or Store Staff ID */}
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="email">
                  {isPlatformLogin
                    ? 'Platform Email Address'
                    : 'Email, Phone or Store Staff ID (OWN-001 / MGR-001 / SLS-001)'}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
                    <User className="h-4 w-4" />
                  </div>
                  <input
                    id="email"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => {
                      const next = e.target.value;
                      setEmail(next);
                      if (identifierError) setIdentifierError(null);
                      if (isPlatformEmail(next)) {
                        setStoreName('');
                        setStoreNameError(null);
                      }
                    }}
                    placeholder={isPlatformLogin ? 'name@dharix.com' : 'OWN-001, 03001234567, or owner@business.pk'}
                    required
                    disabled={isLoading}
                    aria-invalid={Boolean(identifierError)}
                    className={`w-full h-11 pl-11 pr-4 rounded-xl border bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 placeholder:text-slate-600 dark:placeholder:text-slate-600 ${
                      identifierError
                        ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-2 focus:ring-red-500/20'
                        : 'border-slate-300 dark:border-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20'
                    }`}
                  />
                </div>
                {identifierError && (
                  <p className="text-xs font-semibold text-[#DC2626]" role="alert">
                    {identifierError}
                  </p>
                )}
              </div>

              {/* Field 3: Password */}
              <div className="space-y-1">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300" htmlFor="password">
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-600 dark:text-slate-500">
                    <Lock className="h-4 w-4" />
                  </div>
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    placeholder="••••••••"
                    required
                    disabled={isLoading}
                    aria-invalid={Boolean(passwordError)}
                    className={`w-full h-11 pl-11 pr-11 rounded-xl border bg-slate-50/70 dark:bg-slate-950/70 text-slate-900 dark:text-white text-sm shadow-xs transition-all focus:bg-white dark:focus:bg-slate-950 placeholder:text-slate-600 dark:placeholder:text-slate-600 ${
                      passwordError
                        ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-2 focus:ring-red-500/20'
                        : 'border-slate-300 dark:border-slate-700 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-600 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {passwordError && (
                  <p className="text-xs font-semibold text-[#DC2626]" role="alert">
                    {passwordError}
                  </p>
                )}
              </div>

              {/* Options: Remember Me & Offline Counter */}
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-0.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <span>Remember Me</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={offlineMode}
                    onChange={(e) => setOfflineMode(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <span className="flex items-center gap-1">
                    <Wifi className="h-3.5 w-3.5 text-slate-600" /> Offline Counter
                  </span>
                </label>
              </div>

              {/* Primary Action Button (Canonical Dharix Brand Gradient) */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-11 sm:h-12 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 text-white font-bold text-sm sm:text-base shadow-md shadow-blue-900/20 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer mt-1"
              >
                {isLoading ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-current" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                    </svg>
                    <span>{isPlatformLogin ? 'Authenticating Platform...' : 'Authenticating Store...'}</span>
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <span>{isPlatformLogin ? 'Sign In to Platform' : 'Sign In to Store'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </div>
                )}
              </button>

              {/* Subtle Login Mode Switcher (Store Account vs Platform Admin) */}
              <div className="text-center pt-0.5">
                <button
                  type="button"
                  data-testid="toggle-platform-mode-btn"
                  onClick={() => {
                    setError(null);
                    setStoreNameError(null);
                    if (isPlatformLogin) {
                      setLoginMode('store');
                      if (isPlatformEmail(email)) setEmail('');
                    } else {
                      setLoginMode('platform');
                      setStoreName('');
                    }
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-[#1D4ED8] dark:text-slate-400 dark:hover:text-blue-400 underline-offset-2 hover:underline transition-colors"
                >
                  {isPlatformLogin
                    ? '← Sign in to a Store Account instead'
                    : 'Platform Admin / Dharix Manager? Sign in here →'}
                </button>
              </div>
            </form>
            )}

            {/* Bottom Links */}
            <div className="pt-1 text-center space-y-1 text-xs">
              <div>
                <Link
                  href="/forgot-password"
                  className="text-slate-600 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 font-medium transition-colors"
                >
                  Forgot your password?
                </Link>
              </div>
              <div className="text-slate-600 dark:text-slate-400">
                <span>New business? </span>
                <Link href="/register" className="text-blue-600 dark:text-blue-400 font-bold hover:underline">
                  Create new store account →
                </Link>
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
