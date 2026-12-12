import type { Units, Workout } from '../types/workout';

export interface VolumeEquivalencyTier {
  id: string;
  singular: string;
  plural: string;
  weightLbs: number;
  emoji: string;
  signOff: string;
}

export interface VolumeEquivalency {
  tierId: string;
  emoji: string;
  count: number;
  countLabel: string;
  headline: string;
  totalLbs: number;
  progressToNextPct: number;
}

export const VOLUME_EQUIVALENCY_TIERS: VolumeEquivalencyTier[] = [
  { id: 'bowling_ball', singular: 'bowling ball', plural: 'bowling balls', weightLbs: 16, emoji: '🎳', signOff: 'solid start!' },
  { id: 'golden_retriever', singular: 'golden retriever', plural: 'golden retrievers', weightLbs: 65, emoji: '🐕', signOff: 'not bad at all!' },
  { id: 'grizzly_bear', singular: 'grizzly bear', plural: 'grizzly bears', weightLbs: 600, emoji: '🐻', signOff: 'seriously strong!' },
  { id: 'volkswagen', singular: 'Volkswagen', plural: 'Volkswagens', weightLbs: 3000, emoji: '🚗', signOff: 'crushing it!' },
  { id: 'african_elephant', singular: 'African elephant', plural: 'African elephants', weightLbs: 12000, emoji: '🐘', signOff: 'impressive work!' },
  { id: 'school_bus', singular: 'school bus', plural: 'school buses', weightLbs: 25000, emoji: '🚌', signOff: 'absolute powerhouse!' },
  { id: 'blue_whale', singular: 'blue whale', plural: 'blue whales', weightLbs: 300000, emoji: '🐋', signOff: 'unreal strength!' },
  { id: 'statue_of_liberty', singular: 'Statue of Liberty', plural: 'Statues of Liberty', weightLbs: 450000, emoji: '🗽', signOff: 'legendary!' },
];

export function computeCumulativeVolume(workouts: Workout[]): number {
  let total = 0;
  for (const w of workouts) {
    if (!w.completedAt) continue;
    total += Number(w.totalVolume) || 0;
  }
  return Math.round(total);
}

function selectBaseTierIndex(totalLbs: number): number {
  if (totalLbs < 500) return 0; // bowling balls
  if (totalLbs < 3000) return 1; // golden retrievers
  if (totalLbs < 15000) return 2; // grizzly bears
  if (totalLbs < 150000) return 3; // Volkswagens (~5..50 cars)
  if (totalLbs < 600000) return 4; // African elephants
  if (totalLbs < 2500000) return 5; // school buses
  if (totalLbs < 10000000) return 6; // blue whales
  return 7; // Statues of Liberty
}

export function getVolumeEquivalency(
  totalVolume: number,
  units: Units | string = 'lbs',
  variantOffset = 0
): VolumeEquivalency {
  const safeVol = Math.max(0, Number(totalVolume) || 0);
  const totalLbs = units === 'kg' ? safeVol * 2.2046226 : safeVol;

  if (totalLbs <= 0) {
    return {
      tierId: 'volkswagen',
      emoji: '🚗',
      count: 0,
      countLabel: '0',
      headline: "Log your first lifting session to start stacking Volkswagens!",
      totalLbs: 0,
      progressToNextPct: 0,
    };
  }

  const validTiers = VOLUME_EQUIVALENCY_TIERS.filter((t) => totalLbs / t.weightLbs >= 0.5);
  const pool = validTiers.length > 0 ? validTiers : [VOLUME_EQUIVALENCY_TIERS[0]];
  const idealTier = VOLUME_EQUIVALENCY_TIERS[selectBaseTierIndex(totalLbs)];
  const idealPos = Math.max(0, pool.findIndex((t) => t.id === idealTier.id));
  const chosenIdx = ((idealPos + variantOffset) % pool.length + pool.length) % pool.length;
  const tier = pool[chosenIdx];

  const exactCount = totalLbs / tier.weightLbs;
  const roundedDisplay = exactCount >= 10 ? Math.round(exactCount) : Math.round(exactCount * 10) / 10;
  const countLabel =
    roundedDisplay >= 10
      ? roundedDisplay.toLocaleString()
      : String(roundedDisplay).replace(/\.0$/, '');
  const noun = roundedDisplay === 1 ? tier.singular : tier.plural;
  const headline = `So far, you've lifted about ${countLabel} ${noun} — ${tier.signOff}`;

  const fractional = exactCount - Math.floor(exactCount);
  const progressToNextPct = Math.max(2, Math.min(100, Math.round(fractional * 100) || 100));

  return {
    tierId: tier.id,
    emoji: tier.emoji,
    count: roundedDisplay,
    countLabel,
    headline,
    totalLbs: Math.round(totalLbs),
    progressToNextPct,
  };
}
