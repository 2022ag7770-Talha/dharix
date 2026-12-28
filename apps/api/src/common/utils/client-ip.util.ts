/**
 * Proxy-aware real-time client IP extraction & normalization for Express/NestJS
 * behind Nginx, Cloudflare, or Vercel.
 */

const LOOPBACK_DISPLAY = '127.0.0.1 (Localhost)';

/**
 * Strips IPv6-mapped IPv4 prefixes (e.g. "::ffff:203.0.113.25" -> "203.0.113.25")
 * and normalizes loopback addresses ("::1", "127.0.0.1") to "127.0.0.1" for
 * exact comparison.
 */
export function canonicalClientIp(raw?: string | null): string {
  if (!raw) return '';
  let val = String(raw).trim();
  if (!val) return '';

  // Remove any display suffix such as " (Localhost)"
  const parenIdx = val.indexOf('(');
  if (parenIdx > 0) {
    val = val.slice(0, parenIdx).trim();
  }

  // Handle comma-separated lists by taking the leftmost (client) entry
  if (val.includes(',')) {
    val = val.split(',')[0]?.trim() || '';
  }

  // Strip surrounding IPv6 brackets and optional port (e.g. "[::1]:54321")
  if (val.startsWith('[')) {
    const endBracket = val.indexOf(']');
    if (endBracket > 0) {
      val = val.slice(1, endBracket).trim();
    }
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(val)) {
    // Strip IPv4:port suffix (e.g. "203.0.113.25:44321")
    val = val.split(':')[0] || val;
  }

  // Strip IPv6-mapped IPv4 prefix ("::ffff:203.0.113.25" -> "203.0.113.25")
  if (val.toLowerCase().startsWith('::ffff:')) {
    val = val.slice(7);
  }

  // Normalize IPv6 loopback "::1" or "0:0:0:0:0:0:0:1" to IPv4 loopback "127.0.0.1"
  if (val === '::1' || val === '0:0:0:0:0:0:0:1' || val === 'localhost') {
    return '127.0.0.1';
  }

  return val;
}

/**
 * Normalizes a raw IP address for storage and clean UI display:
 * - "::ffff:203.0.113.25" -> "203.0.113.25"
 * - "::1" / "127.0.0.1"   -> "127.0.0.1 (Localhost)"
 */
export function normalizeClientIp(raw?: string | null): string {
  const canonical = canonicalClientIp(raw);
  if (!canonical) return 'Unknown';
  if (canonical === '127.0.0.1') {
    return LOOPBACK_DISPLAY;
  }
  return canonical;
}

function readHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  if (!headers) return undefined;
  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (typeof direct === 'string') return direct;
  if (Array.isArray(direct) && direct.length > 0) return direct[0];
  return undefined;
}

export interface ClientIpRequestLike {
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string | null };
  connection?: { remoteAddress?: string | null };
}

/**
 * Extracts the real client IP in strict proxy-aware priority order:
 * 1. `cf-connecting-ip` (Cloudflare)
 * 2. First IP in `x-forwarded-for` (Nginx / Vercel / AWS ALB)
 * 3. `x-real-ip` (Nginx)
 * 4. `req.ip` / `req.socket.remoteAddress`
 */
export function getClientIp(req?: ClientIpRequestLike | null): string {
  if (!req) return LOOPBACK_DISPLAY;

  const cfIp = readHeader(req.headers, 'cf-connecting-ip');
  if (cfIp?.trim()) return normalizeClientIp(cfIp);

  const xff = readHeader(req.headers, 'x-forwarded-for');
  if (xff?.trim()) {
    const first = xff.split(',')[0]?.trim();
    if (first) return normalizeClientIp(first);
  }

  const realIp = readHeader(req.headers, 'x-real-ip');
  if (realIp?.trim()) return normalizeClientIp(realIp);

  const fallback = req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || '127.0.0.1';
  return normalizeClientIp(fallback);
}

/**
 * Returns true if two IP strings refer to the same canonical client IP.
 */
export function isSameClientIp(a?: string | null, b?: string | null): boolean {
  const ca = canonicalClientIp(a);
  const cb = canonicalClientIp(b);
  if (!ca || !cb) return true;
  return ca === cb;
}
