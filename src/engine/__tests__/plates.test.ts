import { describe, expect, it } from 'vitest';
import { calculatePlates } from '../plates';

describe('calculatePlates', () => {
  it('breaks down common barbell weights on a 45 lb bar', () => {
    expect(calculatePlates(135, 45, 'lbs').perSide).toEqual([45]);
    expect(calculatePlates(185, 45, 'lbs').perSide).toEqual([45, 25]);
    expect(calculatePlates(225, 45, 'lbs').perSide).toEqual([45, 45]);
    expect(calculatePlates(315, 45, 'lbs').perSide).toEqual([45, 45, 45]);
    expect(calculatePlates(160, 45, 'lbs').perSide).toEqual([45, 10, 2.5]);
  });

  it('handles empty bar and sub-bar edge cases', () => {
    const exactBar = calculatePlates(45, 45, 'lbs');
    expect(exactBar.perSide).toEqual([]);
    expect(exactBar.belowBar).toBe(false);

    const below = calculatePlates(30, 45, 'lbs');
    expect(below.perSide).toEqual([]);
    expect(below.belowBar).toBe(true);
    expect(below.achievedWeight).toBe(45);
  });

  it('supports kilogram plates on a 20 kg bar', () => {
    const kg100 = calculatePlates(100, 20, 'kg');
    expect(kg100.perSide).toEqual([25, 15]);
    expect(kg100.achievedWeight).toBe(100);
  });
});
