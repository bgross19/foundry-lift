import type { Units } from '../types/workout';

export interface PlateBreakdown {
  targetWeight: number;
  barWeight: number;
  perSide: number[];
  achievedWeight: number;
  remainder: number;
  belowBar: boolean;
}

const LBS_PLATES = [45, 35, 25, 10, 5, 2.5];
const KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/**
 * Calculates the greedy per-side plate breakdown for a barbell weight.
 */
export function calculatePlates(
  targetWeight: number,
  barWeight = 45,
  units: Units = 'lbs'
): PlateBreakdown {
  const safeTarget = Number.isFinite(targetWeight) ? Math.max(0, targetWeight) : 0;
  const safeBar = Number.isFinite(barWeight) && barWeight > 0 ? barWeight : units === 'kg' ? 20 : 45;

  if (safeTarget <= safeBar) {
    return {
      targetWeight: safeTarget,
      barWeight: safeBar,
      perSide: [],
      achievedWeight: safeTarget < safeBar ? safeBar : safeTarget,
      remainder: 0,
      belowBar: safeTarget < safeBar,
    };
  }

  const plates = units === 'kg' ? KG_PLATES : LBS_PLATES;
  let remainingPerSide = (safeTarget - safeBar) / 2;
  const perSide: number[] = [];

  for (const plate of plates) {
    while (remainingPerSide + 1e-6 >= plate) {
      perSide.push(plate);
      remainingPerSide = Math.round((remainingPerSide - plate) * 1000) / 1000;
    }
  }

  const perSideSum = perSide.reduce((sum, p) => sum + p, 0);
  const achievedWeight = Math.round((safeBar + perSideSum * 2) * 100) / 100;
  const remainder = Math.round((safeTarget - achievedWeight) * 100) / 100;

  return {
    targetWeight: safeTarget,
    barWeight: safeBar,
    perSide,
    achievedWeight,
    remainder,
    belowBar: false,
  };
}
