/**
 * Zero-dependency, high-DPI ISO/IEC 15417 Code-128B & GS1 EAN-13 barcode generator.
 * Produces real scanner-decodable binary bar/space modules both online and offline.
 */

// Official ISO/IEC 15417 Code-128 bar/space width patterns (index 0..106)
// Values 0..94 map directly to ASCII 32..126 in Code Set B.
// 104 = Start B, 106 = Stop (13 modules: 2-3-3-1-1-1-2).
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

// Official GS1 EAN-13 digit encodings
const EAN_L_CODES = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
];
const EAN_G_CODES = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
];
const EAN_R_CODES = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
];
const EAN_FIRST_PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
];

export type BarcodeSymbology = 'AUTO' | 'EAN13' | 'CODE128';

export type EncodedBarcode = {
  /** Alternating [barWidth, spaceWidth, barWidth, ...] starting with a dark bar */
  bars: number[];
  /** Total horizontal module count (excluding quiet zone) */
  totalModules: number;
  symbology: 'EAN13' | 'CODE128';
  value: string;
};

/**
 * Computes GS1 Modulo-10 check digit for a 12-digit EAN-13 payload.
 */
export function computeEan13CheckDigit(twelveDigits: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(twelveDigits[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * Validates whether a string is a valid 13-digit EAN-13 barcode with correct check digit.
 */
export function isValidEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return computeEan13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/**
 * Generates a valid 13-digit EAN-13 barcode using Pakistan GS1 prefix (896)
 * and standard Modulo-10 check digit calculation.
 */
export function generateEan13Barcode(companySeed?: string): string {
  const prefix = '896';
  let seedDigits = '';
  if (companySeed) {
    let hash = 0;
    for (let i = 0; i < companySeed.length; i += 1) {
      hash = (hash * 31 + companySeed.charCodeAt(i)) % 1000;
    }
    seedDigits = String(hash).padStart(3, '0');
  }
  const randomLen = 9 - seedDigits.length;
  let body = seedDigits;
  for (let i = 0; i < randomLen; i += 1) {
    body += Math.floor(Math.random() * 10).toString();
  }
  const twelveDigits = `${prefix}${body}`;
  return `${twelveDigits}${computeEan13CheckDigit(twelveDigits)}`;
}

/**
 * Generates a clean uppercase Code-128 compatible barcode string (e.g. DHX-849201).
 */
export function generateCode128Barcode(prefix = 'DHX'): string {
  const cleanPrefix = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4) || 'DHX';
  const rand = Math.floor(100000 + Math.random() * 900000);
  return `${cleanPrefix}-${rand}`;
}

/**
 * Generates an uppercase retail SKU code based on product name and random suffix.
 */
export function generateRetailSku(name?: string): string {
  const cleaned = (name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  const prefix = cleaned.length >= 2 ? cleaned : 'ITEM';
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${suffix}`;
}

/**
 * Encodes a valid 13-digit EAN-13 string into alternating [bar, space, bar...] widths.
 */
function encodeEan13Modules(digits: string): EncodedBarcode {
  const firstDigit = Number(digits[0]);
  const parity = EAN_FIRST_PARITY[firstDigit] ?? 'LLLLLL';

  let bits = '101'; // Left guard
  for (let i = 0; i < 6; i += 1) {
    const d = Number(digits[i + 1]);
    bits += parity[i] === 'G' ? EAN_G_CODES[d] : EAN_L_CODES[d];
  }
  bits += '01010'; // Center guard
  for (let i = 7; i < 13; i += 1) {
    const d = Number(digits[i]);
    bits += EAN_R_CODES[d];
  }
  bits += '101'; // Right guard

  // Convert bitstring (starting with '1') to run-length alternating [bar, space, ...]
  const bars: number[] = [];
  let current = '1';
  let run = 0;
  for (let i = 0; i < bits.length; i += 1) {
    if (bits[i] === current) {
      run += 1;
    } else {
      bars.push(run);
      current = bits[i];
      run = 1;
    }
  }
  if (run > 0) bars.push(run);

  return {
    bars,
    totalModules: bits.length, // Always 95 modules for EAN-13
    symbology: 'EAN13',
    value: digits,
  };
}

/**
 * Encodes any ASCII printable string into a genuine ISO/IEC 15417 Code-128B barcode
 * with Start B (104), weighted Modulo-103 checksum, and Stop (106).
 */
function encodeCode128BModules(raw: string): EncodedBarcode {
  // Sanitize to printable ASCII 32..126
  const value = (raw || 'DHARIX-0001')
    .trim()
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126 ? ch : '-';
    })
    .join('') || 'DHARIX-0001';

  const codes: number[] = [104]; // Start Code B
  let checksum = 104;

  for (let i = 0; i < value.length; i += 1) {
    const symbolVal = value.charCodeAt(i) - 32;
    codes.push(symbolVal);
    checksum += symbolVal * (i + 1);
  }
  codes.push(checksum % 103); // Modulo-103 check character
  codes.push(106); // Stop pattern

  const bars: number[] = [];
  let totalModules = 0;
  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] ?? CODE128_PATTERNS[0];
    for (let i = 0; i < pattern.length; i += 1) {
      const width = Number(pattern[i]);
      bars.push(width);
      totalModules += width;
    }
  }

  return {
    bars,
    totalModules,
    symbology: 'CODE128',
    value,
  };
}

/**
 * Primary encoder: automatically selects GS1 EAN-13 for valid 13-digit numeric EAN codes,
 * and ISO Code-128B for SKUs, IMEIs, serial numbers, and alphanumeric barcodes.
 */
export function encodeBarcode(code: string, symbology: BarcodeSymbology = 'AUTO'): EncodedBarcode {
  const cleaned = (code || '').trim();
  if ((symbology === 'EAN13' || symbology === 'AUTO') && isValidEan13(cleaned)) {
    return encodeEan13Modules(cleaned);
  }
  return encodeCode128BModules(cleaned || '8960000000000');
}

/**
 * Backward-compatible bar width array helper powered by the real Code-128B / EAN-13 encoder.
 */
export function buildSvgBarcodeBars(code: string): number[] {
  return encodeBarcode(code, 'AUTO').bars;
}
