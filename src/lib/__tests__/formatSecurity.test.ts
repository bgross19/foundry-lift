import { describe, expect, it } from 'vitest';
import { sanitizeCsvCell, toLocalDateString } from '../format';

describe('format security & local date helpers', () => {
  it('neutralizes spreadsheet formula injection prefixes in CSV cells', () => {
    expect(sanitizeCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-SUM(A1:A2)')).toBe("'-SUM(A1:A2)");
    expect(sanitizeCsvCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(sanitizeCsvCell('\tfoo')).toBe("'\tfoo");
    expect(sanitizeCsvCell('\rbar')).toBe("'\rbar");
    expect(sanitizeCsvCell('  =HYPERLINK("https://evil.example")')).toBe(
      '\'  =HYPERLINK("https://evil.example")'
    );
  });

  it('leaves plain numeric and safe text CSV cells unchanged', () => {
    expect(sanitizeCsvCell('-5')).toBe('-5');
    expect(sanitizeCsvCell('+3.5')).toBe('+3.5');
    expect(sanitizeCsvCell('185')).toBe('185');
    expect(sanitizeCsvCell('Bench Press')).toBe('Bench Press');
    expect(sanitizeCsvCell('')).toBe('');
  });

  it('formats dates using local calendar components', () => {
    const d = new Date(2026, 11, 28, 23, 45, 0);
    expect(toLocalDateString(d)).toBe('2026-12-28');
    const jan = new Date(2027, 0, 5, 0, 15, 0);
    expect(toLocalDateString(jan)).toBe('2027-01-05');
  });
});
