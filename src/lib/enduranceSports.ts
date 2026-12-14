import type {
  PlannedWorkoutSport,
  RunDistanceUnit,
  RunLeafStep,
} from '../types/running';
import type { StravaRunSummary, UserSettings } from '../types/workout';

export const STRAVA_RUN_SPORT_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun']);

export const STRAVA_CYCLING_SPORT_TYPES = new Set([
  'Ride',
  'VirtualRide',
  'GravelRide',
  'MountainBikeRide',
  'EBikeRide',
  'EMountainBikeRide',
  'Handcycle',
  'Velomobile',
]);

export function isCyclingStravaSportType(sportType: string): boolean {
  return STRAVA_CYCLING_SPORT_TYPES.has(sportType);
}

export function isRunningStravaSportType(sportType: string): boolean {
  return !isCyclingStravaSportType(sportType);
}

export function getStravaActivitySport(
  activity: Pick<StravaRunSummary, 'sportType'>
): 'run' | 'bike' {
  return isCyclingStravaSportType(activity.sportType) ? 'bike' : 'run';
}

export function isEndurancePlannedSport(
  sport: PlannedWorkoutSport
): sport is 'run' | 'bike' {
  return sport === 'run' || sport === 'bike';
}

export function hasEnduranceFeatures(
  settings: Pick<UserSettings, 'runnerFeaturesEnabled' | 'cyclingFeaturesEnabled'>
): boolean {
  return Boolean(settings.runnerFeaturesEnabled || settings.cyclingFeaturesEnabled);
}

export function filterStravaActivitiesBySettings(
  activities: StravaRunSummary[],
  settings: Pick<UserSettings, 'runnerFeaturesEnabled' | 'cyclingFeaturesEnabled'>
): StravaRunSummary[] {
  const showRuns = Boolean(settings.runnerFeaturesEnabled);
  const showBikes = Boolean(settings.cyclingFeaturesEnabled);
  if (!showRuns && !showBikes) return [];
  if (showRuns && showBikes) return activities;
  return activities.filter((act) => {
    const sport = getStravaActivitySport(act);
    return sport === 'bike' ? showBikes : showRuns;
  });
}

export function getEnduranceTabLabel(
  settings: Pick<UserSettings, 'runnerFeaturesEnabled' | 'cyclingFeaturesEnabled'>
): 'Run' | 'Ride' | 'Plan' {
  if (settings.runnerFeaturesEnabled && settings.cyclingFeaturesEnabled) return 'Plan';
  if (settings.cyclingFeaturesEnabled && !settings.runnerFeaturesEnabled) return 'Ride';
  return 'Run';
}

export function formatCyclingSpeed(
  distanceMeters: number,
  durationSec: number,
  unit: RunDistanceUnit
): string | null {
  if (distanceMeters < 100 || durationSec <= 0) return null;
  const hours = durationSec / 3600;
  if (unit === 'km') {
    const kph = distanceMeters / 1000 / hours;
    return `${Number(kph.toFixed(1))} km/h`;
  }
  const mph = distanceMeters / 1609.344 / hours;
  return `${Number(mph.toFixed(1))} mph`;
}

export const CYCLING_POWER_ZONE_META: Record<
  number,
  { label: string; shortLabel: string; lowPct: number; highPct: number; desc: string }
> = {
  1: { label: 'Active Recovery', shortLabel: 'Z1 Rec', lowPct: 0.35, highPct: 0.55, desc: '<55% FTP' },
  2: { label: 'Endurance', shortLabel: 'Z2 End', lowPct: 0.56, highPct: 0.75, desc: '56–75% FTP' },
  3: { label: 'Tempo / Sweet Spot', shortLabel: 'Z3 Tempo', lowPct: 0.76, highPct: 0.9, desc: '76–90% FTP' },
  4: { label: 'Lactate Threshold', shortLabel: 'Z4 Thr', lowPct: 0.91, highPct: 1.05, desc: '91–105% FTP' },
  5: { label: 'VO2max', shortLabel: 'Z5 VO2', lowPct: 1.06, highPct: 1.2, desc: '106–120% FTP' },
  6: { label: 'Anaerobic', shortLabel: 'Z6 Anaer', lowPct: 1.21, highPct: 1.5, desc: '121–150% FTP' },
  7: { label: 'Neuromuscular', shortLabel: 'Z7 Sprint', lowPct: 1.51, highPct: 2.0, desc: '>150% FTP' },
};

export function resolvePowerZoneWatts(
  zone: number,
  ftpWatts?: number | null
): { lowWatts: number; highWatts: number } | null {
  if (!ftpWatts || !Number.isFinite(ftpWatts) || ftpWatts <= 0) return null;
  const clamped = Math.max(1, Math.min(7, Math.round(zone)));
  const meta = CYCLING_POWER_ZONE_META[clamped];
  if (!meta) return null;
  return {
    lowWatts: Math.round(ftpWatts * meta.lowPct),
    highWatts: Math.round(ftpWatts * meta.highPct),
  };
}

export function resolveLeafStepPowerWatts(
  step: RunLeafStep,
  ftpWatts?: number | null
): { lowWatts: number; highWatts: number } | null {
  if (
    step.target.type === 'power_range' &&
    step.target.powerLowWatts &&
    step.target.powerHighWatts
  ) {
    return {
      lowWatts: Math.min(step.target.powerLowWatts, step.target.powerHighWatts),
      highWatts: Math.max(step.target.powerLowWatts, step.target.powerHighWatts),
    };
  }
  if (step.target.type === 'power_zone' && step.target.powerZone) {
    return resolvePowerZoneWatts(step.target.powerZone, ftpWatts);
  }
  return null;
}
