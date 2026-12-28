'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, KeyRound, Mail, ShieldAlert, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { evaluatePasswordStrength, PasswordStrengthMeter } from '@/components/auth/password-strength-meter';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';

/**
 * Non-crashing Grace Security Onboarding Banner + inline real-time Email/Phone verification modal,
 * plus Forced Strong Password Change modal when `user.mustChangePassword === true`.
 * Never blocks offline POS operation when disconnected.
 */
export function ContactVerificationBanner() {
  const { user, refetch } = useAuth();
  const queryClient = useQueryClient();

  const [dismissed, setDismissed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [channel, setChannel] = useState<'EMAIL' | 'SMS_WHATSAPP'>('EMAIL');
  const [destination, setDestination] = useState('');
  const [otpSentInfo, setOtpSentInfo] = useState<{
    destination: string;
    maskedDestination: string;
    deliveryMode?: string;
  } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Forced password change state (for newly created/reset accounts with mustChangePassword)
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);

  const sendOtpMutation = useMutation({
    mutationFn: () => resources.authSendContactOtp(channel, destination.trim()),
    onSuccess: (res) => {
      setErrMsg(null);
      setOtpSentInfo({
        destination: res.destination,
        maskedDestination: res.maskedDestination,
        deliveryMode: res.deliveryMode,
      });
      setOtpCode('');
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setErrMsg(err?.response?.data?.message || err?.message || 'Could not send verification code.');
    },
  });

  const verifyOtpMutation = useMutation({
    mutationFn: () => {
      if (!otpSentInfo) throw new Error('Request an OTP first');
      return resources.authVerifyContactOtp(channel, otpSentInfo.destination, otpCode.trim());
    },
    onSuccess: async () => {
      setErrMsg(null);
      setSuccessMsg('Contact verified! Your account now supports 2FA and password recovery.');
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
      setTimeout(() => {
        setModalOpen(false);
        setOtpSentInfo(null);
        setSuccessMsg(null);
      }, 1200);
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setErrMsg(err?.response?.data?.message || err?.message || 'Invalid verification code.');
    },
  });

  const forcePwdMutation = useMutation({
    mutationFn: () => resources.authChangePassword(undefined, newPassword),
    onSuccess: async () => {
      setPwdError(null);
      setNewPassword('');
      setConfirmPassword('');
      await refetch();
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setPwdError(err?.response?.data?.message || err?.message || 'Could not update password.');
    },
  });

  if (!user) return null;

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  const needsContactVerification =
    !user.isSuperAdmin && !user.emailVerified && !user.phoneVerified && !dismissed && isOnline;
  const mustChangePwd = Boolean(user.mustChangePassword) && isOnline;
  const pwdStrength = evaluatePasswordStrength(newPassword);

  const openVerifyModal = () => {
    const hasRealEmail = Boolean(user.email && user.email.includes('@'));
    setChannel(hasRealEmail ? 'EMAIL' : 'SMS_WHATSAPP');
    setDestination(hasRealEmail ? user.email : user.phoneNumber || '');
    setOtpSentInfo(null);
    setOtpCode('');
    setErrMsg(null);
    setSuccessMsg(null);
    setModalOpen(true);
  };

  return (
    <>
      {needsContactVerification && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/40 px-4 py-2 text-xs text-amber-950 dark:text-amber-200 print:hidden"
          data-testid="contact-verification-banner"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#D97706]" />
            <span className="font-semibold">
              Secure your account: Verify your Email or Mobile Number to enable 2FA and password recovery.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openVerifyModal}
              className="rounded-lg bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3 py-1 text-xs font-bold text-white shadow-2xs hover:brightness-110"
            >
              Verify Now
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Dismiss security banner"
              className="rounded-md p-1 text-amber-800 dark:text-amber-300 hover:bg-amber-200/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Inline Real-Time Contact Verification Modal (works for ALL roles including SALESPERSON & DHARIX_MANAGER) */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#1D4ED8]" />
                <div>
                  <h3 className="text-sm font-black text-foreground">Verify Email or Mobile Number</h3>
                  <p className="text-xs text-muted-foreground">Real-time 6-digit OTP verification (valid 5 min)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-muted/40 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setChannel('EMAIL');
                  setDestination(user.email || '');
                  setOtpSentInfo(null);
                  setErrMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 ${
                  channel === 'EMAIL' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Verify Email</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChannel('SMS_WHATSAPP');
                  setDestination(user.phoneNumber || '');
                  setOtpSentInfo(null);
                  setErrMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 ${
                  channel === 'SMS_WHATSAPP' ? 'bg-card text-foreground shadow-2xs' : 'text-muted-foreground'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Verify Phone (+92)</span>
              </button>
            </div>

            {errMsg && (
              <div className="rounded-xl border border-red-200 bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#DC2626]">
                {errMsg}
              </div>
            )}
            {successMsg && (
              <div className="rounded-xl border border-emerald-200 bg-[#ECFDF5] px-3 py-2 text-xs font-semibold text-[#059669] flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="space-y-3 text-xs">
              <label className="block font-bold text-foreground">
                {channel === 'EMAIL' ? 'Email Address' : 'Pakistani Mobile Number (03XX-XXXXXXX or +92)'}
                <div className="mt-1 flex gap-2">
                  <input
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder={channel === 'EMAIL' ? 'name@store.pk' : '0300-1234567'}
                    className="h-10 flex-1 rounded-xl border border-border bg-background px-3 text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={sendOtpMutation.isPending || !destination.trim()}
                    onClick={() => sendOtpMutation.mutate()}
                    className="h-10 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3.5 text-xs font-bold text-white disabled:opacity-50 whitespace-nowrap"
                  >
                    {sendOtpMutation.isPending ? 'Sending...' : 'Send Code'}
                  </button>
                </div>
              </label>

              {otpSentInfo && (
                <div className="space-y-2.5 rounded-xl border border-blue-200 bg-[#EFF6FF] dark:bg-blue-950/30 p-3">
                  <p className="text-xs font-semibold text-foreground">
                    Enter the 6-digit code sent to <strong>{otpSentInfo.maskedDestination}</strong>:
                  </p>
                  {otpSentInfo.deliveryMode === 'DEV_CONSOLE' && (
                    <div className="rounded-lg border border-amber-300 bg-[#FFFBEB] px-2.5 py-1.5 text-xs text-amber-900">
                      Local Dev Mode: Check your <strong>API server terminal</strong> for the 6-digit OTP code.
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      maxLength={6}
                      placeholder="123456"
                      className="h-10 flex-1 rounded-xl border border-border bg-background px-3 text-center font-mono text-base font-black tracking-widest"
                    />
                    <button
                      type="button"
                      disabled={verifyOtpMutation.isPending || otpCode.trim().length < 6}
                      onClick={() => verifyOtpMutation.mutate()}
                      className="h-10 rounded-xl bg-[#059669] px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {verifyOtpMutation.isPending ? 'Verifying...' : 'Verify ✓'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Forced Password Change Modal (when mustChangePassword === true on newly created / reset accounts) */}
      {mustChangePwd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#1D4ED8]">
                <KeyRound className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-black text-foreground">Set Your Personal Strong Password</h3>
                <p className="text-xs text-muted-foreground">
                  Required on first sign-in or after an administrator password reset.
                </p>
              </div>
            </div>

            {pwdError && (
              <div className="rounded-xl border border-red-200 bg-[#FEF2F2] px-3 py-2 text-xs font-semibold text-[#DC2626]">
                {pwdError}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!pwdStrength.valid) {
                  setPwdError('Password must meet all 5 strength requirements.');
                  return;
                }
                if (newPassword !== confirmPassword) {
                  setPwdError('Passwords do not match.');
                  return;
                }
                forcePwdMutation.mutate();
              }}
              className="space-y-3 text-xs"
            >
              <label className="block font-bold text-foreground">
                New Strong Password
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />
              </label>
              <PasswordStrengthMeter password={newPassword} />
              <label className="block font-bold text-foreground">
                Confirm New Password
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={forcePwdMutation.isPending || !pwdStrength.valid}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] text-xs font-bold text-white disabled:opacity-50"
              >
                {forcePwdMutation.isPending ? 'Saving Password...' : 'Save Strong Password & Continue'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
