import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function hashManagerPin(pin: string): string {
  const clean = pin.trim();
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(clean, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyManagerPin(pin: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !pin) return false;
  const clean = pin.trim();

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    if (!salt || !hashHex) return false;
    const derived = scryptSync(clean, salt, 32);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  }

  return false;
}
