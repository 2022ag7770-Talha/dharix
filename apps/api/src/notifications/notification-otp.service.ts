import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger, Optional, ServiceUnavailableException, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type OtpDeliveryChannel = 'EMAIL' | 'SMS_WHATSAPP';
export type OtpPurpose = 'LOGIN_2FA' | 'VERIFY_CONTACT' | 'PASSWORD_RESET' | 'SENSITIVE_ACTION';

export interface OtpDispatchResult {
  delivered: boolean;
  mode: 'RESEND' | 'WEBHOOK' | 'DEV_CONSOLE' | 'UNCONFIGURED';
  messageId?: string;
  errorMessage?: string;
}

const RESEND_API_URL = 'https://api.resend.com/emails';
const DEFAULT_EMAIL_FROM = 'Dharix Forge <no-reply@dharix.app>';
export const OTP_VALIDITY_MINUTES = 5;
export const OTP_VALIDITY_MS = OTP_VALIDITY_MINUTES * 60 * 1000;

/**
 * Normalizes Pakistani & international mobile numbers to E.164 (e.g. 0300-1234567 -> +923001234567).
 */
export function normalizePhoneE164(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return null;

  if (/^03\d{9}$/.test(cleaned)) {
    return `+92${cleaned.slice(1)}`;
  }
  if (/^923\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^00923\d{9}$/.test(cleaned)) {
    return `+92${cleaned.slice(4)}`;
  }
  if (/^\+[1-9]\d{9,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 5)}****${clean.slice(-3)}`;
}

export function validateStrongPassword(password: string): { valid: boolean; errors: string[] } {
  const pwd = String(password || '');
  const errors: string[] = [];
  if (pwd.length < 8) errors.push('at least 8 characters');
  if (!/[A-Z]/.test(pwd)) errors.push('at least 1 uppercase letter');
  if (!/[a-z]/.test(pwd)) errors.push('at least 1 lowercase letter');
  if (!/[0-9]/.test(pwd)) errors.push('at least 1 number');
  if (!/[^A-Za-z0-9]/.test(pwd)) errors.push('at least 1 special character (!@#$%^&*)');
  return { valid: errors.length === 0, errors };
}

export function getOtpTtlMinutes(): number {
  return OTP_VALIDITY_MINUTES;
}

/**
 * Computes HMAC-SHA256 hash of a 6-digit OTP using OTP_HASH_SECRET before persisting to VerificationOtp.otpHash.
 */
export function hashOtpWithSecret(otpCode: string, contextSalt = ''): string {
  const secret = process.env.OTP_HASH_SECRET || process.env.JWT_SECRET || 'dharix-otp-hmac-secret';
  const normalized = String(otpCode || '').trim().toUpperCase().replace(/\s+/g, '');
  return createHmac('sha256', secret).update(`${contextSalt}:${normalized}`).digest('hex');
}

/**
 * Constant-time verification using crypto.timingSafeEqual against stored HMAC-SHA256 otpHash.
 */
export function verifyOtpWithSecret(otpCode: string, storedHash: string, contextSalt = ''): boolean {
  try {
    const actual = Buffer.from(hashOtpWithSecret(otpCode, contextSalt), 'hex');
    const expected = Buffer.from(String(storedHash || ''), 'hex');
    if (actual.length === 0 || actual.length !== expected.length) return false;
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function purposeMeta(purpose: OtpPurpose): {
  label: string;
  subtitle: string;
  subjectPrefix: string;
} {
  switch (purpose) {
    case 'PASSWORD_RESET':
      return {
        label: 'Password Reset',
        subtitle:
          'We received a request to reset your Dharix Forge account password. Enter the 6-digit verification code below to continue.',
        subjectPrefix: 'Password Reset Verification Code',
      };
    case 'VERIFY_CONTACT':
      return {
        label: 'Email Verification',
        subtitle:
          'Confirm ownership of this email address to secure your Dharix Forge account and enable two-factor authentication.',
        subjectPrefix: 'Email Verification Code',
      };
    case 'SENSITIVE_ACTION':
      return {
        label: 'Security Action Confirmation',
        subtitle:
          'Please confirm your requested security change on Dharix Forge by entering the 6-digit verification code below.',
        subjectPrefix: 'Security Action Confirmation Code',
      };
    case 'LOGIN_2FA':
    default:
      return {
        label: 'Login Verification (2FA)',
        subtitle:
          'A sign-in attempt requires two-factor verification. Enter the 6-digit code below to complete your sign-in to Dharix Forge.',
        subjectPrefix: 'Login Verification Code (2FA)',
      };
  }
}

@Injectable()
export class NotificationOtpService implements OnModuleInit {
  private readonly logger = new Logger(NotificationOtpService.name);

  constructor(@Optional() private readonly configService?: ConfigService) {}

  private env(key: string): string {
    const fromConfig = this.configService?.get<string>(key);
    const val = fromConfig !== undefined && fromConfig !== null ? String(fromConfig) : process.env[key];
    return (val || '').trim();
  }

  async onModuleInit(): Promise<void> {
    const apiKey = this.env('RESEND_API_KEY');
    const fromAddress = this.env('EMAIL_FROM') || DEFAULT_EMAIL_FROM;

    if (!apiKey) {
      this.logger.warn(
        `Resend API status: RESEND_API_KEY is missing (EMAIL_FROM=${fromAddress}). Email OTP requests will fail until RESEND_API_KEY is configured.`,
      );
      return;
    }

    this.logger.log(`Resend API status: Ready (endpoint=${RESEND_API_URL}, from=${fromAddress})`);
  }

  /**
   * Sends a branded Dharix Forge 6-digit verification code via the Resend HTTP API.
   * Throws a clear ServiceUnavailableException if RESEND_API_KEY is missing or Resend returns non-2xx.
   */
  async sendEmailOtp(
    toEmail: string,
    otpCode: string,
    purpose: OtpPurpose,
    recipientName?: string,
  ): Promise<OtpDispatchResult> {
    const normalizedEmail = String(toEmail || '').trim().toLowerCase();
    const apiKey = this.env('RESEND_API_KEY');
    const from = this.env('EMAIL_FROM') || DEFAULT_EMAIL_FROM;

    if (!apiKey) {
      this.logger.error(`RESEND_API_KEY is missing; cannot send ${purpose} OTP email to ${normalizedEmail}`);
      throw new ServiceUnavailableException(
        'Email verification service is not configured (RESEND_API_KEY is missing). Please contact Dharix support.',
      );
    }

    const ttlMinutes = OTP_VALIDITY_MINUTES;
    const meta = purposeMeta(purpose);
    const subject = `${otpCode} is your Dharix Forge verification code`;
    const greetingName = recipientName?.trim() || 'there';
    const greetingHtml = `Hello ${escapeHtml(greetingName)},`;
    const greetingText = `Hello ${greetingName},`;
    const requestTimestamp =
      new Date().toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'medium',
        timeZone: 'Asia/Karachi',
      }) + ' PKT';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8FAFC;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(11,30,59,0.06);">
          <!-- Branded Dharix Forge Header (#0B1E3B -> #1D4ED8) -->
          <tr>
            <td style="background:#0B1E3B;background:linear-gradient(135deg,#0B1E3B 0%,#1D4ED8 100%);padding:28px 32px;text-align:left;">
              <div style="font-size:24px;font-weight:900;letter-spacing:-0.03em;color:#FFFFFF;line-height:1.1;">Dharix Forge</div>
              <div style="font-size:11px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:#BFDBFE;margin-top:4px;">RETAIL ERP &amp; POS SECURITY</div>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:32px 32px 24px 32px;">
              <div style="display:inline-block;background-color:#EFF6FF;border:1px solid #BFDBFE;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;color:#1D4ED8;letter-spacing:0.04em;text-transform:uppercase;margin-bottom:14px;">
                ${escapeHtml(meta.label)}
              </div>
              <p style="margin:0 0 12px 0;font-size:15px;font-weight:700;color:#0F172A;line-height:1.5;">
                ${greetingHtml}
              </p>
              <p style="margin:0 0 24px 0;font-size:14px;color:#475569;line-height:1.65;">
                ${escapeHtml(meta.subtitle)}
              </p>

              <!-- Centered 6-Digit Verification Code Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;margin:0 0 24px 0;">
                <tr>
                  <td align="center" style="padding:22px 16px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#1D4ED8;margin-bottom:10px;">
                      6-Digit Verification Code
                    </div>
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:34px;font-weight:900;letter-spacing:10px;font-variant-numeric:tabular-nums;color:#0B1E3B;padding-left:10px;line-height:1.2;">
                      ${escapeHtml(otpCode)}
                    </div>
                    <div style="font-size:12px;font-weight:600;color:#1D4ED8;margin-top:12px;">
                      This code expires in ${ttlMinutes} minutes and can only be used once.
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Metadata Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;margin:0 0 8px 0;">
                <tr>
                  <td style="padding:16px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:12px;color:#334155;">
                      <tr>
                        <td style="padding:0 0 6px 0;font-weight:700;color:#0F172A;width:130px;">Code Validity:</td>
                        <td style="padding:0 0 6px 0;color:#475569;">Expires in <strong>${ttlMinutes} minutes</strong> (single use, max 5 attempts)</td>
                      </tr>
                      <tr>
                        <td style="padding:0 0 10px 0;font-weight:700;color:#0F172A;">Request Time:</td>
                        <td style="padding:0 0 10px 0;color:#475569;">${escapeHtml(requestTimestamp)}</td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding-top:10px;border-top:1px solid #E2E8F0;font-size:12px;color:#475569;line-height:1.55;">
                          <strong style="color:#0B1E3B;">Security Notice:</strong> Never share this code with anyone. Dharix Forge staff will never ask for your verification code.
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Corporate Footer -->
          <tr>
            <td style="background-color:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 32px;text-align:center;">
              <p style="margin:0;font-size:11px;color:#64748B;line-height:1.5;">
                Dharix Forge &middot; Retail ERP &amp; POS &middot; Automated Security Notification &middot; Do not reply to this email
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const text = [
      'Dharix Forge — RETAIL ERP & POS SECURITY',
      meta.label,
      '',
      greetingText,
      '',
      meta.subtitle,
      '',
      `Your 6-digit verification code: ${otpCode}`,
      '',
      `Code Validity : Expires in ${ttlMinutes} minutes (single use, max 5 attempts)`,
      `Request Time  : ${requestTimestamp}`,
      '',
      'Security Notice: Never share this code with anyone. Dharix Forge staff will never ask for your verification code.',
      '',
      '---',
      'Dharix Forge · Retail ERP & POS · Automated Security Notification · Do not reply to this email',
    ].join('\n');

    const controller = new AbortController();
    const timeoutMs = Math.max(3000, Number(this.env('RESEND_TIMEOUT_MS') || 10000));
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [normalizedEmail],
          subject,
          html,
          text,
        }),
        signal: controller.signal,
      });

      const bodyText = await response.text().catch(() => '');
      let parsed: { id?: string; message?: string; name?: string } | null = null;
      try {
        parsed = bodyText ? (JSON.parse(bodyText) as { id?: string; message?: string; name?: string }) : null;
      } catch {
        parsed = null;
      }

      if (!response.ok) {
        const detail = parsed?.message || bodyText || `HTTP ${response.status}`;
        this.logger.error(
          `Resend API error (${response.status}) sending ${purpose} OTP to ${normalizedEmail}: ${detail}`,
        );
        throw new ServiceUnavailableException(
          `Failed to deliver verification email via Resend (HTTP ${response.status}). Please try again.`,
        );
      }

      return {
        delivered: true,
        mode: 'RESEND',
        messageId: parsed?.id,
      };
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err;
      const errMsg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Resend API request failed for ${normalizedEmail}: ${errMsg}`);
      throw new ServiceUnavailableException(
        'Verification email delivery timed out or failed. Please try again in a moment.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Sends a 6-digit Phone OTP via authenticated POST webhook (SMS / WhatsApp gateway)
   * with AbortController timeout. Falls back cleanly to terminal console logging in dev mode.
   */
  async sendPhoneOtp(
    phoneNumberE164: string,
    otpCode: string,
    purpose: OtpPurpose,
  ): Promise<OtpDispatchResult> {
    const isProd = process.env.NODE_ENV === 'production';
    const ttlMinutes = OTP_VALIDITY_MINUTES;
    const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim();

    if (!webhookUrl) {
      if (!isProd) {
        // eslint-disable-next-line no-console
        console.log(
          `[DEV PHONE OTP] To: ${phoneNumberE164} | Purpose: ${purpose} | Code: ${otpCode} | TTL: ${ttlMinutes}m`,
        );
        return { delivered: true, mode: 'DEV_CONSOLE' };
      }
      this.logger.error(`SMS_WEBHOOK_URL missing in production; could not deliver ${purpose} OTP to ${phoneNumberE164}`);
      return {
        delivered: false,
        mode: 'UNCONFIGURED',
        errorMessage: 'Verification code delivery failed. Please try again or use your alternate contact.',
      };
    }

    const senderId = process.env.SMS_DEFAULT_SENDER_ID || 'DHARIX';
    const apiKey = process.env.SMS_WEBHOOK_API_KEY?.trim();
    const timeoutMs = Math.max(1000, Number(process.env.SMS_TIMEOUT_MS || 8000));
    const meta = purposeMeta(purpose);
    const message = `${senderId}: Your ${meta.subjectPrefix} is ${otpCode}. Valid for ${ttlMinutes} minutes. Do not share this code.`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          to: phoneNumberE164,
          senderId,
          purpose,
          otpCode,
          message,
          timestamp: new Date().toISOString(),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        this.logger.error(`SMS webhook returned HTTP ${res.status} for ${phoneNumberE164}`);
        return {
          delivered: false,
          mode: 'WEBHOOK',
          errorMessage: 'Verification code delivery failed. Please try again or use your alternate contact.',
        };
      }
      return { delivered: true, mode: 'WEBHOOK' };
    } catch (err) {
      this.logger.error(`SMS webhook failed for ${phoneNumberE164}: ${err instanceof Error ? err.message : String(err)}`);
      return {
        delivered: false,
        mode: 'WEBHOOK',
        errorMessage: 'Verification code delivery failed. Please try again or use your alternate contact.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Unified channel router delegating to sendEmailOtp or sendPhoneOtp.
   */
  async sendOtp(params: {
    channel: OtpDeliveryChannel;
    destination: string;
    otpCode: string;
    purpose: OtpPurpose;
    recipientName?: string;
  }): Promise<OtpDispatchResult> {
    if (params.channel === 'EMAIL') {
      return this.sendEmailOtp(params.destination, params.otpCode, params.purpose, params.recipientName);
    }
    return this.sendPhoneOtp(params.destination, params.otpCode, params.purpose);
  }
}
