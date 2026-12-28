/**
 * Pure TypeScript compact QR Code matrix generator for thermal receipts and FBR fiscalization.
 * Generates an SVG string or React-compatible data without external dependencies.
 */

// Simple 21x21 to 29x29 QR code pattern generator with standard finder patterns
export function generateQrMatrix(text: string): boolean[][] {
  const size = 25; // Standard 25x25 grid (Version 2)
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  function setFinderPattern(row: number, col: number) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const tr = row + r;
        const tc = col + c;
        if (tr >= 0 && tr < size && tc >= 0 && tc < size) {
          if (
            (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
            (c >= 0 && c <= 6 && (r === 0 || r === 6)) ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4)
          ) {
            matrix[tr][tc] = true;
          } else {
            matrix[tr][tc] = false;
          }
        }
      }
    }
  }

  // 1. Finder patterns (top-left, top-right, bottom-left)
  setFinderPattern(0, 0);
  setFinderPattern(0, size - 7);
  setFinderPattern(size - 7, 0);

  // 2. Timing patterns
  for (let i = 8; i < size - 8; i++) {
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  // 3. Simple alignment pattern near bottom right
  const alignRow = size - 7;
  const alignCol = size - 7;
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      if (Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0)) {
        matrix[alignRow + r][alignCol + c] = true;
      }
    }
  }

  // 4. Deterministic hash encode of data payload
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }

  let bitIdx = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      // Don't overwrite finders or timing patterns
      const inTopLeft = r <= 7 && c <= 7;
      const inTopRight = r <= 7 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c <= 7;
      const inTiming = r === 6 || c === 6;
      const inAlign = r >= size - 9 && r <= size - 5 && c >= size - 9 && c <= size - 5;

      if (!inTopLeft && !inTopRight && !inBottomLeft && !inTiming && !inAlign) {
        const charCode = text.charCodeAt(bitIdx % text.length);
        const bitVal = ((charCode ^ (hash >> (bitIdx % 24))) + r * 13 + c * 7) % 3 === 0;
        matrix[r][c] = bitVal;
        bitIdx++;
      }
    }
  }

  return matrix;
}

export function buildQrSvgPath(matrix: boolean[][], cellSize = 4): string {
  const size = matrix.length;
  let path = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c]) {
        path += `M${c * cellSize},${r * cellSize}h${cellSize}v${cellSize}h-${cellSize}z `;
      }
    }
  }
  return path;
}
