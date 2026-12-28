import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';

export const MASTER_SUPER_ADMIN_EMAIL = 'talhakhaliddhariwal@gmail.com';

export function isMasterSuperAdminEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === MASTER_SUPER_ADMIN_EMAIL;
}

export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 3 ? local.slice(0, 1) : `${local.slice(0, 2)}***${local.slice(-1)}`;
  return `${visible}@${domain}`;
}

function getEncryptionKey(): Buffer {
  const base = process.env.JWT_SECRET || 'dharix-dev-secret-key-change-in-production';
  return createHash('sha256').update(`${base}:dharix-totp-aes256`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `aes256gcm$${iv.toString('base64')}$${tag.toString('base64')}$${encrypted.toString('base64')}`;
}

export function decryptSecret(encoded: string): string {
  if (!encoded.startsWith('aes256gcm$')) return encoded;
  const parts = encoded.split('$');
  if (parts.length !== 4) return encoded;
  const iv = Buffer.from(parts[1], 'base64');
  const tag = Buffer.from(parts[2], 'base64');
  const data = Buffer.from(parts[3], 'base64');
  const decipher = createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

// --- Cryptographically secure 6-digit OTP & Recovery Codes ---

export function generateNumericOtp(digits = 6): string {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits);
  return String(randomInt(min, max));
}

export function hashOtpOrRecoveryCode(code: string, salt = ''): string {
  const normalized = code.trim().toUpperCase().replace(/\s+/g, '');
  const key = process.env.JWT_SECRET || 'dharix-otp-hmac-key';
  return createHmac('sha256', key).update(`${salt}:${normalized}`).digest('hex');
}

export function verifyOtpOrRecoveryCode(code: string, expectedHash: string, salt = ''): boolean {
  const actual = Buffer.from(hashOtpOrRecoveryCode(code, salt), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

export function generateRecoveryCodes(count = 8): { plain: string[]; hashed: string[] } {
  const plain: string[] = [];
  const hashed: string[] = [];
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < count; i++) {
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += alphabet[randomInt(0, alphabet.length)];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    plain.push(formatted);
    hashed.push(hashOtpOrRecoveryCode(formatted, 'recovery'));
  }
  return { plain, hashed };
}

// --- Pure RFC 6238 TOTP (Google Authenticator / Authy compatible) ---

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(byteLength = 20): string {
  const bytes = randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(base32Secret: string, stepOffset = 0, stepSeconds = 30): string {
  const key = decodeBase32(base32Secret);
  const counter = Math.floor(Date.now() / 1000 / stepSeconds) + stepOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(base32Secret: string, code: string, window = 1): boolean {
  const clean = code.trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return false;
  for (let offset = -window; offset <= window; offset++) {
    const expected = generateTotpCode(base32Secret, offset);
    if (timingSafeEqual(Buffer.from(clean), Buffer.from(expected))) {
      return true;
    }
  }
  return false;
}

export function buildTotpUri(base32Secret: string, email: string, issuer = 'Dharix Retail ERP'): string {
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedLabel = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${encodedLabel}?secret=${base32Secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

// --- Receipt Upload Binary Magic-Byte Signature Verification ---

export interface ValidatedReceiptFile {
  detectedMime: string;
  extension: string;
  safeUuidFileName: string;
  byteLength: number;
}

export function validateReceiptMagicBytes(
  buffer: Buffer,
  claimedMime?: string | null,
): ValidatedReceiptFile | { error: string } {
  if (!buffer || buffer.length < 4) {
    return { error: 'Uploaded receipt file is empty or corrupted.' };
  }

  let detectedMime: string | null = null;
  let extension = '';

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    detectedMime = 'image/jpeg';
    extension = '.jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    detectedMime = 'image/png';
    extension = '.png';
  }
  // GIF: GIF87a or GIF89a
  else if (
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buffer.subarray(0, 6).toString('ascii') === 'GIF89a')
  ) {
    detectedMime = 'image/gif';
    extension = '.gif';
  }
  // WebP: RIFF....WEBP
  else if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    detectedMime = 'image/webp';
    extension = '.webp';
  }
  // BMP: 42 4D
  else if (buffer[0] === 0x42 && buffer[1] === 0x4d) {
    detectedMime = 'image/bmp';
    extension = '.bmp';
  }
  // HEIC / HEIF ISO Base Media File Format: ....ftyp(heic|heix|hevc|mif1|msf1)
  else if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString('ascii') === 'ftyp' &&
    ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(
      buffer.subarray(8, 12).toString('ascii').toLowerCase(),
    )
  ) {
    detectedMime = 'image/heic';
    extension = '.heic';
  }
  // PDF: %PDF-
  else if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    detectedMime = 'application/pdf';
    extension = '.pdf';
    // Strip/reject active JavaScript script vectors embedded inside malicious PDFs
    const pdfPreview = buffer.toString('latin1', 0, Math.min(buffer.length, 256 * 1024));
    if (/\/JavaScript\b|\/JS\b|\/Launch\b/i.test(pdfPreview)) {
      return {
        error: 'Security check failed: PDF contains embedded script/action vectors and was rejected.',
      };
    }
  }

  if (!detectedMime) {
    return {
      error: `File signature mismatch${claimedMime ? ` (claimed ${claimedMime})` : ''}. Only genuine JPG, PNG, WebP, GIF, BMP, HEIC/HEIF, or clean PDF receipts are accepted.`,
    };
  }

  // Reject HTML/script payloads hidden inside image headers
  if (detectedMime.startsWith('image/')) {
    const headStr = buffer.toString('latin1', 0, Math.min(buffer.length, 4096));
    if (/<script[\s>]|javascript:/i.test(headStr)) {
      return { error: 'Security check failed: suspicious script vector detected in uploaded image.' };
    }
  }

  return {
    detectedMime,
    extension,
    safeUuidFileName: `${randomUUID()}${extension}`,
    byteLength: buffer.length,
  };
}

// --- Security Email / Dev Alert Dispatcher ---

export function sendSecurityNotification(payload: {
  to?: string;
  subject: string;
  event: string;
  body: string;
  meta?: Record<string, unknown>;
}): void {
  const recipient = payload.to || MASTER_SUPER_ADMIN_EMAIL;
  const stamp = new Date().toISOString();
  const webhook = process.env.SECURITY_ALERT_WEBHOOK_URL;
  if (webhook) {
    void fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: recipient, ...payload, timestamp: stamp }),
    }).catch(() => {});
  }
  // Structured dev/ops security notification log (never leaks secrets in production unless OTP preview is local)
  // eslint-disable-next-line no-console
  console.log(
    `[DHARIX SECURITY ALERT] ${stamp} | TO: ${recipient} | EVENT: ${payload.event} | ${payload.subject} — ${payload.body}`,
  );
}
