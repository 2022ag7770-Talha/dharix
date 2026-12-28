import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger, Optional, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

export type OtpDeliveryChannel = 'EMAIL' | 'SMS_WHATSAPP';
export type OtpPurpose = 'LOGIN_2FA' | 'VERIFY_CONTACT' | 'PASSWORD_RESET' | 'SENSITIVE_ACTION';

export interface OtpDispatchResult {
  delivered: boolean;
  mode: 'SMTP' | 'WEBHOOK' | 'DEV_CONSOLE' | 'UNCONFIGURED';
  messageId?: string;
  errorMessage?: string;
}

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
  const parsed = Number(process.env.OTP_TTL_MINUTES || 5);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(30, parsed) : 5;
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
  title: string;
  subtitle: string;
  subjectPrefix: string;
} {
  switch (purpose) {
    case 'PASSWORD_RESET':
      return {
        label: 'Password Reset',
        title: 'Password Reset',
        subtitle: 'We received a request to reset your Dharix Retail ERP account password. Enter the verification code below to continue.',
        subjectPrefix: 'Password Reset Verification Code',
      };
    case 'VERIFY_CONTACT':
      return {
        label: 'Contact Verification',
        title: 'Contact Verification',
        subtitle: 'Confirm ownership of this email address to secure your Dharix Retail ERP account and enable two-factor authentication.',
        subjectPrefix: 'Contact Verification Code',
      };
    case 'SENSITIVE_ACTION':
      return {
        label: 'Security Action Confirmation',
        title: 'Security Action Confirmation',
        subtitle: 'Please confirm your requested security change on Dharix Retail ERP by entering the verification code below.',
        subjectPrefix: 'Security Action Confirmation Code',
      };
    case 'LOGIN_2FA':
    default:
      return {
        label: 'Login Verification (2FA)',
        title: 'Login Verification (2FA)',
        subtitle: 'A sign-in attempt requires two-factor verification. Enter the 6-digit code below to complete your sign-in to Dharix Retail ERP.',
        subjectPrefix: 'Login Verification Code (2FA)',
      };
  }
}

@Injectable()
export class NotificationOtpService implements OnModuleInit {
  private readonly logger = new Logger(NotificationOtpService.name);
  private smtpTransporter: Transporter | null = null;

  constructor(@Optional() private readonly configService?: ConfigService) {}

  private env(key: string): string {
    const fromConfig = this.configService?.get<string>(key);
    const val = fromConfig !== undefined && fromConfig !== null ? String(fromConfig) : process.env[key];
    return (val || '').trim();
  }

  private getResolvedSmtpConfig(): {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
  } | null {
    const host = this.env('SMTP_HOST');
    const user = this.env('SMTP_USER');
    const rawPass = this.env('SMTP_PASS');
    // Gmail App Passwords are often copied in 4x4 groups with spaces ("xxxx xxxx xxxx xxxx")
    const pass = host.toLowerCase().includes('gmail')
      ? rawPass.replace(/\s+/g, '')
      : rawPass;
    if (!host || !user || !pass) return null;

    const port = Number(this.env('SMTP_PORT') || 465);
    const secureEnv = this.env('SMTP_SECURE');
    const secure = secureEnv ? secureEnv.toLowerCase() === 'true' : port === 465;

    return { host, port, secure, user, pass };
  }

  async onModuleInit(): Promise<void> {
    const cfg = this.getResolvedSmtpConfig();

    if (!cfg) {
      this.logger.warn(
        'SMTP status: Awaiting App Password (SMTP_HOST, SMTP_USER, or SMTP_PASS is blank in apps/api/.env — using DEV_CONSOLE OTP fallback in non-production).',
      );
      return;
    }

    const transporter = this.getOrCreateTransporter();
    if (!transporter) return;

    try {
      await transporter.verify();
      this.logger.log(
        `SMTP status: Ready (${cfg.host}:${cfg.port} secure=${cfg.secure} authenticated as ${cfg.user})`,
      );
    } catch (err) {
      this.logger.warn(
        `SMTP status: Verification failed (${err instanceof Error ? err.message : String(err)}). Check SMTP_HOST/SMTP_USER/SMTP_PASS in apps/api/.env.`,
      );
    }
  }

  private getOrCreateTransporter(): Transporter | null {
    const cfg = this.getResolvedSmtpConfig();
    if (!cfg) return null;

    if (!this.smtpTransporter) {
      this.smtpTransporter = nodemailer.createTransport({
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        auth: { user: cfg.user, pass: cfg.pass },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      });
    }

    return this.smtpTransporter;
  }

  /**
   * Sends a branded Dharix HTML Email OTP via Nodemailer.
   * Falls back cleanly to terminal console logging in non-production when SMTP creds are unset.
   */
  async sendEmailOtp(
    toEmail: string,
    otpCode: string,
    purpose: OtpPurpose,
    recipientName?: string,
  ): Promise<OtpDispatchResult> {
    const isProd = process.env.NODE_ENV === 'production';
    const ttlMinutes = getOtpTtlMinutes();
    const meta = purposeMeta(purpose);
    const transporter = this.getOrCreateTransporter();

    if (!transporter) {
      if (!isProd) {
        // eslint-disable-next-line no-console
        console.log(
          `[DEV EMAIL OTP] To: ${toEmail} | Purpose: ${purpose} | Code: ${otpCode} | TTL: ${ttlMinutes}m`,
        );
        return { delivered: true, mode: 'DEV_CONSOLE' };
      }
      this.logger.error(`SMTP credentials missing in production; could not deliver ${purpose} OTP to ${toEmail}`);
      return {
        delivered: false,
        mode: 'UNCONFIGURED',
        errorMessage: 'Verification code delivery failed. Please try again or use your alternate contact.',
      };
    }

    const fromName = this.env('SMTP_FROM_NAME') || 'Dharix Security';
    const fromEmail = this.env('SMTP_FROM_EMAIL') || this.env('SMTP_USER') || 'no-reply@dharix.com';
    const greetingName = recipientName?.trim() || 'there';
    const greetingHtml = `Hello ${escapeHtml(greetingName)},`;
    const greetingText = `Hello ${greetingName},`;
    const requestTimestamp = new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'medium',
      timeZone: 'Asia/Karachi',
    }) + ' PKT';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>Dharix ${escapeHtml(meta.subjectPrefix)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8FAFC;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(11,30,59,0.06);">
          <!-- Corporate Brand Header -->
          <tr>
            <td style="background:#0B1E3B;background:linear-gradient(135deg,#0B1E3B 0%,#1D4ED8 100%);padding:28px 32px;text-align:left;">
              <div style="font-size:24px;font-weight:900;letter-spacing:-0.03em;color:#FFFFFF;line-height:1.1;">Dharix</div>
              <div style="font-size:11px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:#BFDBFE;margin-top:4px;">RETAIL ERP</div>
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
                    <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Liberation Mono',monospace;font-size:32px;font-weight:900;letter-spacing:10px;font-variant-numeric:tabular-nums;color:#0B1E3B;padding-left:10px;line-height:1.2;">
                      ${escapeHtml(otpCode)}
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
                          <strong style="color:#0B1E3B;">Security Notice:</strong> Never share this code with anyone. Dharix staff will never ask for your verification code.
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
                Dharix Retail ERP &amp; POS &middot; Automated Security Notification &middot; Do not reply to this email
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
      'Dharix — RETAIL ERP',
      `${meta.label}`,
      '',
      greetingText,
      '',
      meta.subtitle,
      '',
      `Your 6-digit verification code: ${otpCode}`,
      '',
      `Code Validity : ${ttlMinutes} minutes (single use, max 5 attempts)`,
      `Request Time  : ${requestTimestamp}`,
      '',
      'Security Notice: Never share this code with anyone. Dharix staff will never ask for your verification code.',
      '',
      '---',
      'Dharix Retail ERP & POS · Automated Security Notification · Do not reply to this email',
    ].join('\n');

    try {
      const info = await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: toEmail,
        subject: `Dharix ${meta.subjectPrefix}`,
        text,
        html,
      });
      return { delivered: true, mode: 'SMTP', messageId: info?.messageId };
    } catch (err) {
      this.logger.error(`SMTP sendEmailOtp failed for ${toEmail}: ${err instanceof Error ? err.message : String(err)}`);
      return {
        delivered: false,
        mode: 'SMTP',
        errorMessage: 'Verification code delivery failed. Please try again or use your alternate contact.',
      };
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
    const ttlMinutes = getOtpTtlMinutes();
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
