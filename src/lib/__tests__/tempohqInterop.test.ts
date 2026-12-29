import { describe, expect, it } from 'vitest';
import { getActiveAppUnlockOffer, getSyncPassPricing } from '../../data/pricing';
import {
  cleanTempoHqWorkoutNotes,
  clearPendingTempoHqToken,
  loadPendingTempoHqToken,
  savePendingTempoHqToken,
} from '../tempohqClient';

describe('TempoHQ <-> Foundry interop pricing and handoff helpers', () => {
  it('applies 50% TempoHQ runner discount across App Unlock and Sync Pass without stacking Founding', () => {
    const tempoOffer = getActiveAppUnlockOffer({
      promoEnabled: true,
      tempohqDiscountEligible: true,
    });
    expect(tempoOffer.isTempoHqDiscount).toBe(true);
    expect(tempoOffer.isFoundingMemberPromo).toBe(false);
    expect(tempoOffer.priceUsd).toBe(12.5);
    expect(tempoOffer.display).toBe('$12.50');
    expect(tempoOffer.regularDisplay).toBe('$24.99');

    const foundingOffer = getActiveAppUnlockOffer({
      promoEnabled: true,
      tempohqDiscountEligible: false,
    });
    expect(foundingOffer.isTempoHqDiscount).toBe(false);
    expect(foundingOffer.isFoundingMemberPromo).toBe(true);
    expect(foundingOffer.priceUsd).toBe(19.99);

    const tempoSync = getSyncPassPricing(true);
    expect(tempoSync.isTempoHqDiscount).toBe(true);
    expect(tempoSync.annualAmountDisplay).toBe('$7.50');
    expect(tempoSync.monthlyAmountDisplay).toBe('$1.00');
    expect(tempoSync.regularAnnualAmountDisplay).toBe('$14.99');

    const regularSync = getSyncPassPricing(false);
    expect(regularSync.isTempoHqDiscount).toBe(false);
    expect(regularSync.annualAmountDisplay).toBe('$14.99');
    expect(regularSync.monthlyAmountDisplay).toBe('$1.99');
  });

  it('safely persists and clears pending TempoHQ connect tokens when sessionStorage exists', () => {
    savePendingTempoHqToken('abc123');
    clearPendingTempoHqToken();
    expect(loadPendingTempoHqToken()).toBeNull();
  });

  it('deduplicates and formats TempoHQ workout notes cleanly', () => {
    expect(
      cleanTempoHqWorkoutNotes(
        'On Your Own · OYO · OYO\nRoutines: Strides\nStrides: 4 x 20 seconds at 5k effort'
      )
    ).toBe('On Your Own · Strides: 4 x 20 seconds at 5k effort');

    expect(
      cleanTempoHqWorkoutNotes(
        'On Your Own · OYO · OYO Routines: Strides Strides: 4 x 20 seconds at 5k effort'
      )
    ).toBe('On Your Own · Strides: 4 x 20 seconds at 5k effort');

    expect(cleanTempoHqWorkoutNotes('3:30-5:00p · OYO · OYO\nRoutines: CORE')).toBe(
      '3:30-5:00p · On Your Own · Routines: CORE'
    );

    expect(
      cleanTempoHqWorkoutNotes(
        'WU: 10 min • 20 min Tempo • CD: 10 min\nOn Your Own · OYO · OYO\nRoutines: Alpha Hard, Strides'
      )
    ).toBe(
      'WU: 10 min • 20 min Tempo • CD: 10 min\nOn Your Own · Routines: Alpha Hard, Strides'
    );

    expect(
      cleanTempoHqWorkoutNotes(
        'WU: 10 min • 20 min Tempo • CD: 10 min\nOn Your Own · OYO · OYO\nRoutines: Alpha Hard, Strides\nStrides: 4 x 20 seconds at 5k effort'
      )
    ).toBe(
      'WU: 10 min • 20 min Tempo • CD: 10 min\nOn Your Own · Routines: Alpha Hard · Strides: 4 x 20 seconds at 5k effort'
    );

    expect(
      cleanTempoHqWorkoutNotes(
        '3:30 – 5:00p · Cathedral Track\nStrides: 5 x 20 seconds at 5k effort'
      )
    ).toBe('3:30 – 5:00p · Cathedral Track · Strides: 5 x 20 seconds at 5k effort');

    expect(
      cleanTempoHqWorkoutNotes('Focus on cadence\nNegative split final mile')
    ).toBe('Focus on cadence\nNegative split final mile');
  });
});
