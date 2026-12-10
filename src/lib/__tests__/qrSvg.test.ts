import { describe, expect, it } from 'vitest';
import { generateQrMatrix } from '../qrSvg';

describe('local zero-dependency QR matrix generator', () => {
  it('generates a deterministic Version 2 (25x25) matrix for https://app.foundrylift.com/', () => {
    const first = generateQrMatrix('https://app.foundrylift.com/');
    const second = generateQrMatrix('https://app.foundrylift.com/');

    expect(first.size).toBe(25);
    expect(first.modules).toHaveLength(25);
    expect(first.modules[0]).toHaveLength(25);
    expect(first).toEqual(second);

    // Check 7x7 finder corners are solid dark borders + 3x3 centers
    const corners = [
      [0, 0],
      [0, first.size - 7],
      [first.size - 7, 0],
    ];
    for (const [top, left] of corners) {
      expect(first.modules[top][left]).toBe(true);
      expect(first.modules[top + 6][left + 6]).toBe(true);
      expect(first.modules[top + 3][left + 3]).toBe(true);
      expect(first.modules[top + 1][left + 1]).toBe(false);
    }
  });
});
