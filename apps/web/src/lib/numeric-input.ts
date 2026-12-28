import type React from 'react';

/**
 * Sanitizes numeric string input for POS & financial forms:
 * - Strips negative signs, scientific notation, and non-numeric characters
 * - Fixes leading-zero glitches ("0310" -> "310") while preserving "0" and "0.5"
 * - Optionally caps at a maximum numeric bound without producing NaN
 */
export function sanitizePositiveNumberInput(
  raw: string,
  options?: { allowDecimal?: boolean; max?: number },
): string {
  const allowDecimal = options?.allowDecimal ?? true;
  if (!raw) return '';

  let cleaned = allowDecimal ? raw.replace(/[^0-9.]/g, '') : raw.replace(/[^0-9]/g, '');

  if (allowDecimal) {
    const firstDot = cleaned.indexOf('.');
    if (firstDot !== -1) {
      cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
    }
  }

  // Eliminate leading-zero glitches like "0310" -> "310", while keeping "0" or "0.25"
  if (cleaned.length > 1 && cleaned.startsWith('0') && !cleaned.startsWith('0.')) {
    cleaned = cleaned.replace(/^0+/, '') || '0';
  }

  if (cleaned === '.') {
    cleaned = '0.';
  }

  if (options?.max !== undefined && cleaned !== '' && cleaned !== '0.') {
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return '';
    if (parsed > options.max) {
      return String(options.max);
    }
  }

  return cleaned;
}

/**
 * Blocks '-', '+', 'e', 'E' (and '.' for integer-only fields) on numeric inputs.
 */
export function blockInvalidNumberKey(
  e: React.KeyboardEvent<HTMLInputElement>,
  allowDecimal = true,
) {
  const blocked = allowDecimal ? ['-', '+', 'e', 'E'] : ['-', '+', 'e', 'E', '.'];
  if (blocked.includes(e.key)) {
    e.preventDefault();
  }
}

/**
 * Prevents accidental scroll-wheel changes when hovering over focused numeric inputs.
 */
export function preventWheelChange(e: React.WheelEvent<HTMLInputElement>) {
  e.currentTarget.blur();
}
