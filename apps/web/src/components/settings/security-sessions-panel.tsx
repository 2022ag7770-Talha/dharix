'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Mail,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { evaluatePasswordStrength, PasswordStrengthMeter } from '@/components/auth/password-strength-meter';
import { useAuth } from '@/contexts/auth-context';
import { resources } from '@/lib/resources';

function formatDeviceLabel(ua?: string | null): string {
  if (!ua) return 'Browser Session';
  const os = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac OS')
      ? 'macOS'
      : ua.includes('Android')
        ? 'Android'
        : ua.includes('iPhone') || ua.includes('iPad')
          ? 'iOS'
          : ua.includes('Linux')
            ? 'Linux'
            : 'Desktop';
  const browser = ua.includes('Edg/')
    ? 'Edge'
    : ua.includes('Chrome/')
      ? 'Chrome'
      : ua.includes('Firefox/')
        ? 'Firefox'
        : ua.includes('Safari/')
          ? 'Safari'
          : 'Web Client';
  return `${browser} on ${os}`;
}

export function SecuritySessionsPanel() {
  const queryClient = useQueryClient();
  const { logout, refetch } = useAuth();

  // Contact verification state
  const [emailInput, setEmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [contactOtpState, setContactOtpState] = useState<{
    channel: 'EMAIL' | 'SMS_WHATSAPP';
    destination: string;
    maskedDestination: string;
    deliveryMode?: string;
  } | null>(null);
  const [contactOtpCode, setContactOtpCode] = useState('');

  // TOTP & Recovery state
  const [totpSetup, setTotpSetup] = useState<{
    qrCodeDataUrl: string;
    manualKey: string;
    otpauthUrl: string;
  } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpModalError, setTotpModalError] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Change password & optional 2FA disable confirmation state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showDisable2faConfirm, setShowDisable2faConfirm] = useState(false);
  const [disable2faPassword, setDisable2faPassword] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const profileQuery = useQuery({
    queryKey: ['auth-security-profile'],
    queryFn: resources.authSecurityProfile,
  });

  useEffect(() => {
    if (profileQuery.data) {
      setEmailInput((prev) => prev || profileQuery.data.email || '');
      setPhoneInput((prev) => prev || profileQuery.data.phoneNumber || '');
    }
  }, [profileQuery.data]);

  const sendContactOtpMutation = useMutation({
    mutationFn: (payload: { channel: 'EMAIL' | 'SMS_WHATSAPP'; destination: string }) =>
      resources.authSendContactOtp(payload.channel, payload.destination),
    onSuccess: (res) => {
      setContactOtpState({
        channel: res.channel,
        destination: res.destination,
        maskedDestination: res.maskedDestination,
        deliveryMode: res.deliveryMode,
      });
      setContactOtpCode('');
      setFeedback({
        type: 'success',
        text: `6-digit verification code sent via ${res.channel === 'SMS_WHATSAPP' ? 'SMS/WhatsApp' : 'Email'} to ${res.maskedDestination}.`,
      });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({ type: 'error', text: err?.response?.data?.message || err?.message || 'Could not send verification code.' });
    },
  });

  const verifyContactOtpMutation = useMutation({
    mutationFn: () => {
      if (!contactOtpState) throw new Error('Request an OTP first');
      return resources.authVerifyContactOtp(contactOtpState.channel, contactOtpState.destination, contactOtpCode.trim());
    },
    onSuccess: async (res) => {
      setContactOtpState(null);
      setContactOtpCode('');
      setFeedback({
        type: 'success',
        text: `${res.channel === 'SMS_WHATSAPP' ? 'Mobile Number' : 'Email'} verified ✓ — your account is now protected for 2FA & recovery.`,
      });
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({ type: 'error', text: err?.response?.data?.message || err?.message || 'Invalid verification code.' });
    },
  });

  const setupTotpMutation = useMutation({
    mutationFn: resources.authSetupTotp,
    onSuccess: (data) => {
      setTotpSetup({
        qrCodeDataUrl: data.qrCodeDataUrl,
        manualKey: data.manualKey || data.secret,
        otpauthUrl: data.otpauthUrl || data.otpauthUri,
      });
      setTotpVerifyCode('');
      setTotpModalError(null);
      setFeedback(null);
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({ type: 'error', text: err?.response?.data?.message || err?.message || 'Could not start TOTP setup.' });
    },
  });

  const confirmTotpMutation = useMutation({
    mutationFn: () => {
      if (!totpSetup) throw new Error('No setup active');
      return resources.authVerifyTotpSetup(totpVerifyCode.trim());
    },
    onSuccess: (res) => {
      setTotpSetup(null);
      setTotpVerifyCode('');
      setTotpModalError(null);
      setRecoveryCodes(res.recoveryCodes);
      setFeedback({
        type: 'success',
        text: 'Authenticator App (TOTP) linked & verified! Save your 8 one-time recovery codes below in a secure place.',
      });
      queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
    onError: (err: { response?: { data?: { message?: string | string[] } }; message?: string }) => {
      const raw = err?.response?.data?.message;
      const msg = Array.isArray(raw)
        ? raw.join(', ')
        : typeof raw === 'string' && raw.trim()
          ? raw
          : err?.message || 'Invalid authenticator code. Please check your app time sync and try again.';
      setTotpModalError(msg);
    },
  });

  const disableTotpMutation = useMutation({
    mutationFn: () => resources.authDisableTotp(),
    onSuccess: () => {
      setFeedback({
        type: 'success',
        text: 'Authenticator App (TOTP) unlinked from your account.',
      });
      queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Could not unlink Authenticator App.',
      });
    },
  });

  const preferredMethodMutation = useMutation({
    mutationFn: (method: 'EMAIL_OTP' | 'AUTHENTICATOR_APP') =>
      resources.authSetPreferredTwoFactorMethod(method),
    onSuccess: (res) => {
      setFeedback({
        type: 'success',
        text:
          res.preferredTwoFactorMethod === 'AUTHENTICATOR_APP'
            ? 'Default login verification set to Authenticator App (TOTP). Logins will prompt directly for your 6-digit app code without sending emails.'
            : 'Default login verification set to Email OTP. A fresh 6-digit code will be sent via Resend on login.',
      });
      queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || err?.message || 'Could not update default login verification method.',
      });
    },
  });

  const toggle2faMutation = useMutation({
    mutationFn: (payload: {
      enabled: boolean;
      channel: 'EMAIL' | 'SMS_WHATSAPP' | 'TOTP' | 'NONE';
      currentPassword?: string;
    }) =>
      resources.authToggleTwoFactor(
        payload.enabled,
        payload.channel === 'TOTP' ? 'TOTP' : 'EMAIL_OTP',
        payload.channel,
        payload.currentPassword,
      ),
    onSuccess: (res) => {
      if (res.recoveryCodes) setRecoveryCodes(res.recoveryCodes);
      setShowDisable2faConfirm(false);
      setDisable2faPassword('');
      setFeedback({
        type: 'success',
        text: res.twoFactorEnabled
          ? `Email 2FA enabled (${res.twoFactorChannel || 'EMAIL'}) — a fresh 6-digit code will be emailed on every login.`
          : 'Email 2FA turned off — your store account now uses password-only login.',
      });
      queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({ type: 'error', text: err?.response?.data?.message || err?.message || 'Could not update 2FA setting.' });
    },
  });

  const changePwdMutation = useMutation({
    mutationFn: () => resources.authChangePassword(currentPassword, newPassword),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: 'Strong password updated securely with Argon2id.' });
      queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
    onError: (err: { response?: { data?: { message?: string } }; message?: string }) => {
      setFeedback({ type: 'error', text: err?.response?.data?.message || err?.message || 'Could not change password.' });
    },
  });

  const regenRecoveryMutation = useMutation({
    mutationFn: resources.authRegenerateRecoveryCodes,
    onSuccess: (res) => {
      setRecoveryCodes(res.recoveryCodes);
      setFeedback({
        type: 'success',
        text: '8 fresh one-time recovery codes generated. Previous recovery codes are now invalid.',
      });
      queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (sessionId: string) => resources.authRevokeSession(sessionId),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Device session revoked immediately.' });
      queryClient.invalidateQueries({ queryKey: ['auth-security-profile'] });
    },
  });

  const revokeAllMutation = useMutation({
    mutationFn: resources.authRevokeAllSessions,
    onSuccess: () => {
      setFeedback({
        type: 'success',
        text: 'All active sessions invalidated across all devices. Signing you out cleanly...',
      });
      setTimeout(() => {
        void logout();
      }, 900);
    },
  });

  const copyText = (key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const profile = profileQuery.data;
  const isTotpLinked = Boolean(profile?.totpEnabled || profile?.hasTotpConfigured);
  const preferredMethod: 'EMAIL_OTP' | 'AUTHENTICATOR_APP' =
    profile?.preferredTwoFactorMethod === 'AUTHENTICATOR_APP' && isTotpLinked
      ? 'AUTHENTICATOR_APP'
      : 'EMAIL_OTP';
  const pwdStrength = evaluatePasswordStrength(newPassword);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'border-emerald-300 bg-[#ECFDF5] text-[#059669]'
              : 'border-red-300 bg-[#FEF2F2] text-[#DC2626]'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. Real-Time Email & Pakistani Phone (+92) Contact Verification */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/50 text-[#059669]">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">
                Verified Recovery Contacts (Email &amp; Mobile Number)
              </h3>
              <p className="text-xs text-muted-foreground">
                Keep at least one verified Email or Pakistani Mobile Number (+92) linked for 2FA OTPs and self-serve password recovery.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2 text-xs">
          {/* Email Verification Card */}
          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-[#1D4ED8]" /> Email Address
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  profile?.emailVerified
                    ? 'bg-[#ECFDF5] text-[#059669]'
                    : 'bg-[#FFFBEB] text-[#D97706]'
                }`}
              >
                {profile?.emailVerified ? 'Verified ✓' : 'Unverified'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                disabled={profile?.isMasterSuperAdmin}
                placeholder="name@store.pk"
                className="h-9 flex-1 rounded-xl border border-border bg-background px-3 text-xs font-mono disabled:opacity-60"
              />
              <button
                type="button"
                disabled={sendContactOtpMutation.isPending || !emailInput.trim()}
                onClick={() => sendContactOtpMutation.mutate({ channel: 'EMAIL', destination: emailInput.trim() })}
                className="h-9 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-3 text-xs font-bold text-white disabled:opacity-50 whitespace-nowrap"
              >
                Send Verification Code
              </button>
            </div>
          </div>

          {/* Mobile Phone Verification Card */}
          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-foreground inline-flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5 text-[#059669]" /> Pakistani Mobile (+92 SMS/WhatsApp)
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  profile?.phoneVerified
                    ? 'bg-[#ECFDF5] text-[#059669]'
                    : 'bg-[#FFFBEB] text-[#D97706]'
                }`}
              >
                {profile?.phoneVerified ? 'Verified ✓' : 'Unverified'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="0300-1234567 or +923001234567"
                className="h-9 flex-1 rounded-xl border border-border bg-background px-3 text-xs font-mono"
              />
              <button
                type="button"
                disabled={sendContactOtpMutation.isPending || !phoneInput.trim()}
                onClick={() => sendContactOtpMutation.mutate({ channel: 'SMS_WHATSAPP', destination: phoneInput.trim() })}
                className="h-9 rounded-xl bg-[#059669] px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
              >
                Send Verification Code
              </button>
            </div>
          </div>
        </div>

        {/* Inline 6-Digit Contact OTP Entry Box */}
        {contactOtpState && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-[#EFF6FF] dark:bg-blue-950/40 p-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-foreground">
                Enter the 6-digit OTP sent to <strong>{contactOtpState.maskedDestination}</strong>{' '}
                <span className="font-semibold text-[#1D4ED8] dark:text-blue-300">(valid for 5 minutes, single use)</span>:
              </p>
              {contactOtpState.deliveryMode === 'DEV_CONSOLE' && (
                <span className="rounded-lg border border-amber-300 bg-[#FFFBEB] px-2.5 py-1 text-amber-900 font-semibold">
                  Check API server terminal for the 6-digit dev OTP
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={contactOtpCode}
                onChange={(e) => setContactOtpCode(e.target.value)}
                maxLength={6}
                placeholder="6-digit OTP"
                className="h-9 w-40 rounded-xl border border-border bg-background px-3 text-center font-mono text-sm font-black tracking-widest"
              />
              <button
                type="button"
                disabled={verifyContactOtpMutation.isPending || contactOtpCode.trim().length < 6}
                onClick={() => verifyContactOtpMutation.mutate()}
                className="h-9 rounded-xl bg-[#059669] px-4 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {verifyContactOtpMutation.isPending ? 'Verifying...' : 'Confirm & Mark Verified ✓'}
              </button>
              <button
                type="button"
                disabled={sendContactOtpMutation.isPending}
                onClick={() =>
                  sendContactOtpMutation.mutate({
                    channel: contactOtpState.channel,
                    destination: contactOtpState.destination,
                  })
                }
                className="h-9 rounded-xl border border-blue-300 bg-background px-3 text-xs font-bold text-[#1D4ED8] hover:bg-blue-50 disabled:opacity-50"
              >
                {sendContactOtpMutation.isPending ? 'Resending...' : 'Resend Code'}
              </button>
              <button
                type="button"
                onClick={() => setContactOtpState(null)}
                className="h-9 rounded-xl border border-border px-3 text-xs font-bold text-muted-foreground"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. Two-Factor Authentication (Email OTP, Phone SMS/WhatsApp OTP, Authenticator App TOTP) */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EFF6FF] dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-foreground">
                Two-Factor Authentication (2FA — Email, Phone SMS/WhatsApp &amp; TOTP)
              </h3>
              <p className="text-xs text-muted-foreground">
                Protect <strong>{profile?.email || 'your account'}</strong> with 6-digit OTPs, Authenticator App (RFC 6238 TOTP), and 8 one-time recovery codes.
              </p>
            </div>
          </div>

          {profile && (
            <div className="flex flex-wrap items-center gap-2">
              {profile.twoFactorEnforced ? (
                <span
                  data-testid="mandatory-2fa-badge"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#059669]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>
                    {profile.isMasterSuperAdmin
                      ? 'Permanently Enforced (Master Super Admin)'
                      : 'Permanently Enforced (Dharix Account Manager)'}
                  </span>
                </span>
              ) : (
                <span
                  data-testid="optional-2fa-status-pill"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                    profile.twoFactorEnabled
                      ? 'border-emerald-300 bg-[#ECFDF5] text-[#059669]'
                      : 'border-border bg-muted/40 text-muted-foreground'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      profile.twoFactorEnabled ? 'bg-[#10B981]' : 'bg-slate-400'
                    }`}
                  />
                  <span>
                    {profile.twoFactorEnabled
                      ? `Email 2FA Active (${profile.twoFactorChannel || 'EMAIL'})`
                      : 'Password-Only Login (Default)'}
                  </span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Store User Optional Email 2FA Toggle Card (with Password Confirmation to Disable) */}
        {profile && !profile.twoFactorEnforced && (
          <div
            data-testid="email-2fa-toggle-card"
            className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-[#EFF6FF]/60 dark:bg-blue-950/20 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 max-w-2xl">
                <p className="text-xs font-black text-foreground flex items-center gap-1.5">
                  <Mail className="h-4 w-4 text-[#1D4ED8]" />
                  <span>Enable Email 2FA (Optional Extra Security)</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {profile.twoFactorEnabled ? (
                    <>
                      Every login sends a fresh 6-digit verification code to{' '}
                      <strong className="text-foreground">{profile.email}</strong>. Confirm your password below to turn
                      it off.
                    </>
                  ) : profile.emailVerified ? (
                    <>
                      Store accounts use fast password-only login by default. Turn this on to require a fresh 6-digit
                      email code sent to <strong className="text-foreground">{profile.email}</strong> on every login.
                    </>
                  ) : (
                    <>
                      Verify your email address in the section above first to activate optional Email 2FA on your store
                      account.
                    </>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {profile.twoFactorEnabled ? (
                  <button
                    type="button"
                    data-testid="toggle-email-2fa-off-btn"
                    disabled={toggle2faMutation.isPending}
                    onClick={() => {
                      setShowDisable2faConfirm((prev) => !prev);
                      setDisable2faPassword('');
                    }}
                    className="inline-flex h-9 items-center gap-2 rounded-xl border border-red-200 bg-[#FEF2F2] px-3.5 text-xs font-bold text-[#DC2626] hover:bg-red-100 disabled:opacity-50"
                  >
                    <span>{showDisable2faConfirm ? 'Cancel' : 'Turn Off Email 2FA'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={false}
                    data-testid="toggle-email-2fa-on-btn"
                    disabled={toggle2faMutation.isPending || !profile.emailVerified}
                    onClick={() => toggle2faMutation.mutate({ enabled: true, channel: 'EMAIL' })}
                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white shadow-xs hover:brightness-110 disabled:opacity-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{toggle2faMutation.isPending ? 'Enabling...' : 'Enable Email 2FA'}</span>
                  </button>
                )}
              </div>
            </div>

            {showDisable2faConfirm && profile.twoFactorEnabled && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  toggle2faMutation.mutate({
                    enabled: false,
                    channel: 'NONE',
                    currentPassword: disable2faPassword,
                  });
                }}
                className="flex flex-wrap items-center gap-2 pt-2 border-t border-blue-200/70 dark:border-blue-900/50"
              >
                <input
                  type="password"
                  required
                  value={disable2faPassword}
                  onChange={(e) => setDisable2faPassword(e.target.value)}
                  placeholder="Enter your current password to confirm"
                  data-testid="disable-2fa-password-input"
                  className="h-9 flex-1 min-w-[220px] rounded-xl border border-border bg-background px-3 text-xs"
                />
                <button
                  type="submit"
                  data-testid="confirm-disable-2fa-btn"
                  disabled={toggle2faMutation.isPending || !disable2faPassword.trim()}
                  className="h-9 rounded-xl bg-[#DC2626] px-4 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {toggle2faMutation.isPending ? 'Confirming...' : 'Confirm & Turn Off 2FA'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Default Login Verification Method Selector (Authenticator App vs. Email OTP) */}
        {profile && (profile.twoFactorEnforced || profile.twoFactorEnabled || isTotpLinked) && (
          <div
            data-testid="preferred-2fa-method-card"
            className="rounded-xl border border-[#1D4ED8]/25 bg-gradient-to-r from-[#EFF6FF]/70 to-transparent dark:from-blue-950/30 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-black text-[#0B1E3B] dark:text-blue-200 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                  <span>Default Login Verification Method</span>
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Choose which 2FA prompt appears first when you sign in. You can always switch methods on the login screen.
                </p>
              </div>
              {preferredMethodMutation.isPending && (
                <span className="text-xs font-bold text-[#1D4ED8] dark:text-blue-300">Saving...</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                data-testid="prefer-authenticator-btn"
                disabled={!isTotpLinked || preferredMethodMutation.isPending}
                onClick={() => {
                  if (preferredMethod !== 'AUTHENTICATOR_APP') {
                    preferredMethodMutation.mutate('AUTHENTICATOR_APP');
                  }
                }}
                className={`text-left rounded-xl border p-3.5 transition-all flex items-start gap-3 ${
                  preferredMethod === 'AUTHENTICATOR_APP'
                    ? 'border-[#1D4ED8] bg-white dark:bg-slate-900 ring-2 ring-[#1D4ED8]/20 shadow-xs'
                    : 'border-border bg-background/80 hover:border-[#1D4ED8]/50'
                } disabled:opacity-55 disabled:cursor-not-allowed`}
              >
                <span
                  className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    preferredMethod === 'AUTHENTICATOR_APP'
                      ? 'border-[#1D4ED8]'
                      : 'border-slate-400'
                  }`}
                >
                  {preferredMethod === 'AUTHENTICATOR_APP' && (
                    <span className="h-2 w-2 rounded-full bg-[#1D4ED8]" />
                  )}
                </span>
                <div className="space-y-0.5">
                  <p className="font-black text-foreground flex items-center gap-1.5">
                    <span>Authenticator App (Offline, Instant)</span>
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {isTotpLinked
                      ? 'Prompts directly for your 6-digit TOTP code without sending login emails.'
                      : 'Link an Authenticator App below first to enable this option.'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                data-testid="prefer-email-otp-btn"
                disabled={preferredMethodMutation.isPending}
                onClick={() => {
                  if (preferredMethod !== 'EMAIL_OTP') {
                    preferredMethodMutation.mutate('EMAIL_OTP');
                  }
                }}
                className={`text-left rounded-xl border p-3.5 transition-all flex items-start gap-3 ${
                  preferredMethod === 'EMAIL_OTP'
                    ? 'border-[#1D4ED8] bg-white dark:bg-slate-900 ring-2 ring-[#1D4ED8]/20 shadow-xs'
                    : 'border-border bg-background/80 hover:border-[#1D4ED8]/50'
                } disabled:opacity-55`}
              >
                <span
                  className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    preferredMethod === 'EMAIL_OTP'
                      ? 'border-[#1D4ED8]'
                      : 'border-slate-400'
                  }`}
                >
                  {preferredMethod === 'EMAIL_OTP' && (
                    <span className="h-2 w-2 rounded-full bg-[#1D4ED8]" />
                  )}
                </span>
                <div className="space-y-0.5">
                  <p className="font-black text-foreground">Email OTP (6-digit code via Resend)</p>
                  <p className="text-[11px] text-muted-foreground">
                    Sends a fresh single-use 5-minute 6-digit verification code to your email on every login.
                  </p>
                </div>
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {/* Authenticator App TOTP Card */}
          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#1D4ED8]" />
                <span className="text-xs font-black text-foreground">Authenticator App (TOTP — Google Auth / Authy)</span>
              </div>
              <span
                data-testid="totp-status-badge"
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  isTotpLinked
                    ? 'bg-[#ECFDF5] text-[#059669] border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-muted text-muted-foreground border border-border'
                }`}
              >
                {isTotpLinked ? 'Linked' : 'Not Linked'}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Generate offline 6-digit login codes using Google Authenticator, Authy, Microsoft Authenticator, or 1Password without waiting for email delivery.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="setup-totp-btn"
                disabled={setupTotpMutation.isPending}
                onClick={() => setupTotpMutation.mutate()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 px-3.5 text-xs font-bold text-white shadow-xs transition-all disabled:opacity-60"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>
                  {setupTotpMutation.isPending
                    ? 'Generating QR...'
                    : isTotpLinked
                      ? 'Re-link Authenticator App'
                      : 'Setup Authenticator App (QR)'}
                </span>
              </button>

              {isTotpLinked && !profile?.isMasterSuperAdmin && (
                <button
                  type="button"
                  disabled={disableTotpMutation.isPending}
                  onClick={() => {
                    if (window.confirm('Unlink Authenticator App (TOTP) from your account?')) {
                      disableTotpMutation.mutate();
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/30 px-3 text-xs font-bold text-[#DC2626] dark:text-red-300 hover:bg-[#DC2626] hover:text-white transition-colors disabled:opacity-50"
                >
                  <span>{disableTotpMutation.isPending ? 'Unlinking...' : 'Unlink'}</span>
                </button>
              )}
            </div>
          </div>

          {/* TOTP Authenticator App QR Setup Modal (#0B1E3B / #1D4ED8) */}
          {totpSetup && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto"
              onClick={() => setTotpSetup(null)}
            >
              <div
                className="w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden my-auto"
                onClick={(e) => e.stopPropagation()}
                data-testid="totp-setup-modal"
              >
                <div
                  className="flex items-center justify-between px-5 py-4 text-white"
                  style={{ background: 'linear-gradient(135deg, #0B1E3B 0%, #1D4ED8 100%)' }}
                >
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-emerald-300" />
                    <div>
                      <h3 className="text-sm font-black tracking-tight">Setup Authenticator App (TOTP)</h3>
                      <p className="text-[11px] text-blue-100">
                        Google Authenticator · Authy · Microsoft Authenticator · 1Password
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTotpSetup(null)}
                    aria-label="Close TOTP setup modal"
                    className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setTotpModalError(null);
                    confirmTotpMutation.mutate();
                  }}
                  className="p-5 space-y-4 text-xs"
                >
                  {totpModalError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-300 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/40 px-3 py-2.5 text-xs font-semibold text-[#DC2626] dark:text-red-300 flex items-start gap-2"
                    >
                      <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{totpModalError}</span>
                    </div>
                  )}

                  {/* Step 1: Real Scannable QR Code PNG */}
                  <div className="flex flex-col items-center text-center space-y-2">
                    <p className="font-bold text-foreground">
                      1. Scan this QR code in your Authenticator App
                    </p>
                    <div className="rounded-2xl border-2 border-[#0B1E3B]/15 bg-white p-3 shadow-xs">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={totpSetup.qrCodeDataUrl}
                        alt="Dharix TOTP Authenticator QR Code"
                        width={196}
                        height={196}
                        className="h-48 w-48 object-contain"
                      />
                    </div>
                  </div>

                  {/* Step 2: Copyable Base32 Manual Setup Key */}
                  <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      2. Or enter this Base32 manual key
                    </p>
                    <div className="flex items-center gap-2">
                      <code
                        data-testid="totp-manual-key"
                        className="flex-1 rounded-lg border border-border bg-background px-2.5 py-2 font-mono text-xs font-black tracking-wider text-foreground break-all select-all"
                      >
                        {totpSetup.manualKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => copyText('totp', totpSetup.manualKey)}
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF] dark:bg-blue-950/50 px-3 text-xs font-bold text-[#1D4ED8] dark:text-blue-300 hover:bg-blue-100 shrink-0"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{copiedKey === 'totp' ? 'Copied!' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Step 3: Live 6-Digit Verification Input */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="totp-verify-code"
                      className="block font-bold text-foreground"
                    >
                      3. Enter the live 6-digit code from your app to verify &amp; link
                    </label>
                    <input
                      id="totp-verify-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      required
                      maxLength={6}
                      value={totpVerifyCode}
                      onChange={(e) => {
                        setTotpVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (totpModalError) setTotpModalError(null);
                      }}
                      placeholder="000000"
                      className="w-full h-11 rounded-xl border border-border bg-background px-4 text-center font-mono text-lg font-black tracking-[0.35em] text-foreground focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-600/20"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTotpSetup(null)}
                      className="flex-1 h-10 rounded-xl border border-border bg-background text-xs font-bold text-muted-foreground hover:text-foreground"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      data-testid="verify-link-totp-btn"
                      disabled={confirmTotpMutation.isPending || totpVerifyCode.trim().length !== 6}
                      className="flex-1 h-10 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] hover:brightness-110 text-xs font-bold text-white shadow-sm disabled:opacity-50"
                    >
                      {confirmTotpMutation.isPending ? 'Verifying...' : 'Verify & Link'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 8 One-Time Recovery Codes Card */}
          <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-600" />
                <span className="text-xs font-black text-foreground">Emergency Recovery Codes</span>
              </div>
              <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-bold text-[#1D4ED8]">
                {profile?.recoveryCodesRemaining ?? 0} remaining
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Store 8 single-use recovery codes offline (stored hashed in PostgreSQL) in case you lose access to email or your authenticator device.
            </p>
            <button
              type="button"
              disabled={regenRecoveryMutation.isPending}
              onClick={() => regenRecoveryMutation.mutate()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground hover:bg-muted"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${regenRecoveryMutation.isPending ? 'animate-spin' : ''}`} />
              <span>Generate 8 New Recovery Codes</span>
            </button>

            {recoveryCodes && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/30 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black uppercase text-amber-900 dark:text-amber-200">
                    Save Now — Shown Only Once
                  </p>
                  <button
                    type="button"
                    onClick={() => copyText('recovery', recoveryCodes.join('\n'))}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-400 bg-white dark:bg-slate-900 px-2 py-0.5 text-xs font-bold"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedKey === 'recovery' ? 'Copied All!' : 'Copy All'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono text-xs font-black text-slate-900 dark:text-amber-100">
                  {recoveryCodes.map((c) => (
                    <span key={c} className="rounded-md bg-white/90 dark:bg-slate-900 px-2 py-1 text-center border border-amber-200 dark:border-amber-800">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Strong Password Update */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5 border-b border-border pb-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-foreground">Update Account Password</h3>
            <p className="text-xs text-muted-foreground">
              Requires minimum 8 characters with uppercase, lowercase, number, and special symbol (hashed with Argon2id).
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!pwdStrength.valid) {
              setFeedback({ type: 'error', text: 'New password must meet all 5 strength rules.' });
              return;
            }
            if (newPassword !== confirmPassword) {
              setFeedback({ type: 'error', text: 'New passwords do not match.' });
              return;
            }
            changePwdMutation.mutate();
          }}
          className="grid gap-3 md:grid-cols-3 text-xs"
        >
          <label className="block font-bold text-foreground">
            Current Password
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
            />
          </label>
          <label className="block font-bold text-foreground">
            New Strong Password
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
            />
          </label>
          <label className="block font-bold text-foreground">
            Confirm New Password
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 h-9 w-full rounded-xl border border-border bg-background px-3 text-xs"
            />
          </label>
          <div className="md:col-span-3 space-y-3">
            <PasswordStrengthMeter password={newPassword} />
            <button
              type="submit"
              disabled={changePwdMutation.isPending || !pwdStrength.valid}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] px-4 text-xs font-bold text-white disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{changePwdMutation.isPending ? 'Updating...' : 'Update Password'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* 4. Active Sessions & Devices Panel */}
      <section className="rounded-2xl border border-border bg-card p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0B1E3B] dark:text-slate-200">
              <Laptop className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-black text-foreground">
                  Active Sessions &amp; Devices ({profile?.activeSessions.length ?? 0})
                </h3>
                <span
                  data-testid="single-browser-lock-badge"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-[#ECFDF5] px-2.5 py-0.5 text-xs font-bold text-[#059669]"
                >
                  <Lock className="h-3 w-3" />
                  <span>Single Active Browser Enforced</span>
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Short-lived 15-min Access JWTs + rotating 7-day Refresh Tokens (tokenVersion #{profile?.tokenVersion ?? 1}).
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={revokeAllMutation.isPending}
            onClick={() => revokeAllMutation.mutate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#DC2626] px-3.5 text-xs font-bold text-white shadow-xs hover:bg-red-700 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{revokeAllMutation.isPending ? 'Revoking All...' : 'Log Out All Devices'}</span>
          </button>
        </div>

        {/* Single Active Browser Session Policy Notice */}
        <div
          data-testid="single-ip-lock-card"
          className="rounded-xl border border-border bg-muted/20 p-4 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-0.5 max-w-2xl">
            <p className="text-xs font-black text-foreground flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" />
              <span>Single Active Browser Session Lock</span>
              {profile?.lastLoginIp && (
                <span className="font-mono text-xs font-semibold text-muted-foreground">
                  · Last Recorded IP: {profile.lastLoginIp}
                </span>
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              Each account can only remain signed in on <strong>one browser or device at a time</strong> (enforced via database <code>tokenVersion</code> &amp; <code>activeSessionId</code>). Signing in elsewhere automatically logs out the previous session. Client IP addresses are recorded strictly for security auditing and will not interrupt active shifts when ISP or mobile IPs rotate.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#059669]">
              <Lock className="h-3.5 w-3.5" />
              <span>Always Active</span>
            </span>
          </div>
        </div>

        {(profile?.activeSessions.length ?? 0) === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">No active refresh sessions recorded.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3">Device / Browser</th>
                  <th className="py-2.5 px-3">IP Address</th>
                  <th className="py-2.5 px-3">Signed In</th>
                  <th className="py-2.5 px-3">Expires</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {(profile?.activeSessions ?? []).map((sess) => (
                  <tr key={sess.id} className="hover:bg-muted/20">
                    <td className="py-2.5 px-3">
                      <p className="font-bold text-foreground">{formatDeviceLabel(sess.userAgent)}</p>
                      <p className="text-xs text-muted-foreground truncate max-w-xs">{sess.userAgent || '—'}</p>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-foreground" data-testid="session-ip-cell">
                      {sess.ipAddress || '127.0.0.1 (Localhost)'}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">
                      {new Date(sess.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">
                      {new Date(sess.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        disabled={revokeSessionMutation.isPending}
                        onClick={() => revokeSessionMutation.mutate(sess.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-[#FEF2F2] dark:bg-red-950/30 px-2.5 py-1 text-xs font-bold text-[#DC2626] hover:bg-red-100"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Revoke</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
