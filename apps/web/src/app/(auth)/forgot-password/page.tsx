'use client';

import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Mail, ShieldCheck, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { evaluatePasswordStrength, PasswordStrengthMeter } from '@/components/auth/password-strength-meter';
import { DharixLogo } from '@/components/brand/dharix-logo';
import { ThemeToggle } from '@/components/theme-toggle';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [identifier, setIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [channel, setChannel] = useState<'EMAIL' | 'SMS_WHATSAPP'>('EMAIL');
  const [maskedDestination, setMaskedDestination] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(newPassword);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResendNotice(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/forgot-password/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          Array.isArray(data?.message) ? data.message.join(', ') : data?.message || 'Could not send reset code.',
        );
      }
      setResetToken(data.resetToken);
      setChannel(data.channel === 'SMS_WHATSAPP' ? 'SMS_WHATSAPP' : 'EMAIL');
      setMaskedDestination(data.maskedDestination || '');
      setDeliveryMode(data.deliveryMode || null);
      setOtpCode('');
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request password reset.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendResetOtp = async () => {
    setError(null);
    setResendNotice(null);
    setResending(true);
    try {
      const res = await fetch(`${API_URL}/auth/forgot-password/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          Array.isArray(data?.message) ? data.message.join(', ') : data?.message || 'Could not resend reset code.',
        );
      }
      setResetToken(data.resetToken);
      setMaskedDestination(data.maskedDestination || maskedDestination);
      setDeliveryMode(data.deliveryMode || deliveryMode);
      setOtpCode('');
      setResendNotice('A fresh 6-digit verification code has been sent (valid for 5 minutes).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend reset code.');
    } finally {
      setResending(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!strength.valid) {
      setError('Password must meet all 5 strength requirements below.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/auth/forgot-password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resetToken,
          code: otpCode.trim(),
          newPassword,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          Array.isArray(data?.message) ? data.message[0] : data?.message || 'Could not reset password.',
        );
      }
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#F8FAFC] dark:bg-[#020617] px-4 py-10 relative">
      <div className="absolute top-6 right-6">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xl space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <Link href="/">
            <DharixLogo size="md" />
          </Link>
          <h1 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
            Recover Account Password
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Verify with a 6-digit OTP sent to your verified Email or Pakistani Mobile Number.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-semibold text-[#DC2626] dark:text-red-300">
            {error}
          </div>
        )}

        {step === 'request' && (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="recovery-id" className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Email, Store Staff ID, or Mobile Number
              </label>
              <input
                id="recovery-id"
                type="text"
                required
                autoFocus
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. owner@dharix.com, SLS-001, or 03001234567"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] text-white font-bold text-sm shadow-md hover:brightness-110 disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              <span>{loading ? 'Sending 6-Digit OTP...' : 'Send Recovery Code'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <div className="text-center pt-1">
              <Link href="/login" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8] hover:underline">
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Sign In</span>
              </Link>
            </div>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleCompleteReset} className="space-y-3.5" data-testid="forgot-reset-form">
            <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-[#EFF6FF] dark:bg-blue-950/40 p-3 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
              {channel === 'SMS_WHATSAPP' ? (
                <Smartphone className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5" />
              ) : (
                <Mail className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5" />
              )}
              <span>
                We sent a 6-digit OTP via <strong>{channel === 'SMS_WHATSAPP' ? 'SMS / WhatsApp' : 'Email'}</strong> to{' '}
                <strong className="text-slate-900 dark:text-white">{maskedDestination}</strong>.{' '}
                <span className="font-semibold text-[#1D4ED8] dark:text-blue-300">Valid for 5 minutes (single use).</span>
              </span>
            </div>

            {resendNotice && (
              <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-[#059669] dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{resendNotice}</span>
              </div>
            )}

            {deliveryMode === 'DEV_CONSOLE' && (
              <div className="rounded-xl border border-amber-300 bg-[#FFFBEB] px-3 py-2 text-xs text-amber-900">
                Local Dev Mode: Check your <strong>API server terminal</strong> for the 6-digit recovery OTP.
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="reset-otp" className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                6-Digit Verification Code
              </label>
              <input
                id="reset-otp"
                type="text"
                required
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-center font-mono text-lg font-black tracking-[0.25em]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="new-pwd" className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                New Strong Password
              </label>
              <input
                id="new-pwd"
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, Upper, Lower, Number & Symbol"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm"
              />
            </div>

            <PasswordStrengthMeter password={newPassword} />

            <div className="space-y-1">
              <label htmlFor="confirm-pwd" className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Confirm New Password
              </label>
              <input
                id="confirm-pwd"
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter strong password"
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !strength.valid || otpCode.trim().length < 6}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] text-white font-bold text-sm shadow-md disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="h-4 w-4" />
              <span>{loading ? 'Updating Password...' : 'Verify OTP & Reset Password'}</span>
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  setStep('request');
                  setError(null);
                  setResendNotice(null);
                }}
                className="font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400"
              >
                ← Change Email / ID
              </button>
              <button
                type="button"
                disabled={resending}
                onClick={handleResendResetOtp}
                className="font-bold text-[#1D4ED8] hover:underline disabled:opacity-50"
              >
                {resending ? 'Resending...' : 'Resend Code'}
              </button>
            </div>
          </form>
        )}

        {step === 'done' && (
          <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] p-5 text-center space-y-3" data-testid="forgot-reset-done">
            <CheckCircle2 className="h-10 w-10 text-[#059669] mx-auto" />
            <div className="space-y-1">
              <h2 className="text-base font-black text-slate-900">Password Updated!</h2>
              <p className="text-xs text-slate-700">
                Your password has been securely updated with Argon2id and all older sessions have been signed out.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-5 text-xs font-bold text-white shadow-sm"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Sign In with New Password</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
