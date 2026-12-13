import type { ConsistencyStats, HeatmapActivityKind, HeatmapDay } from '../engine/freshness';
import { formatDistanceMeters } from '../engine/runningZones';
import type { RunDistanceUnit } from '../types/running';

export const HEATMAP_ACTIVITY_META: Record<
  HeatmapActivityKind,
  { label: string; color: string }
> = {
  lift: { label: 'Lift', color: 'var(--emerald)' },
  run: { label: 'Run', color: 'var(--blue)' },
  mobility: { label: 'Mobility', color: 'var(--amber)' },
};

export type HeatmapCellMode =
  | 'future'
  | 'empty'
  | 'single'
  | 'diagonal_split'
  | 'tri_diagonal';

export interface HeatmapCellVisual {
  mode: HeatmapCellMode;
  activities: HeatmapActivityKind[];
  colors: string[];
  title: string;
}

/**
 * Resolves the color mode (`single`, corner-to-corner `diagonal_split`, or 3-band `tri_diagonal`)
 * and accessible tooltip title for one Consistency Heatmap cell.
 */
export function getHeatmapCellVisual(day: HeatmapDay): HeatmapCellVisual {
  if (day.isFuture) {
    return {
      mode: 'future',
      activities: [],
      colors: [],
      title: `${day.dateKey}: Upcoming`,
    };
  }

  if (day.activities.length === 0) {
    return {
      mode: 'empty',
      activities: [],
      colors: [],
      title: `${day.dateKey}: Rest day`,
    };
  }

  const colors = day.activities.map((a) => HEATMAP_ACTIVITY_META[a].color);
  const parts: string[] = [];
  if (day.liftCount > 0) {
    const names = day.liftTitles.length > 0 ? day.liftTitles.join(', ') : 'Lift';
    parts.push(`Lift: ${names}`);
  }
  if (day.runCount > 0) {
    const names = day.runTitles.length > 0 ? day.runTitles.join(', ') : 'Run';
    parts.push(`Run: ${names}`);
  }
  if (day.mobilityCount > 0) {
    const names = day.mobilityTitles.length > 0 ? day.mobilityTitles.join(', ') : 'Mobility';
    parts.push(`Mobility: ${names}`);
  }
  if ((day.ptCount ?? 0) > 0) {
    const names = day.ptTitles && day.ptTitles.length > 0 ? day.ptTitles.join(', ') : 'Physical Therapy';
    parts.push(`PT: ${names}`);
  }

  const mode: HeatmapCellMode =
    day.activities.length === 1
      ? 'single'
      : day.activities.length === 2
      ? 'diagonal_split'
      : 'tri_diagonal';

  return {
    mode,
    activities: day.activities,
    colors,
    title: `${day.dateKey}: ${parts.join(' · ')}`,
  };
}

/**
 * Formats a concise human-readable breakdown for the tapped Consistency Heatmap square.
 */
export function formatHeatmapDayDetail(day: HeatmapDay, runUnit: RunDistanceUnit): string {
  if (day.activities.length === 0) {
    return 'Rest day';
  }

  const parts: string[] = [];
  if (day.liftCount > 0) {
    const names = day.liftTitles.length > 0 ? day.liftTitles.join(', ') : `${day.liftCount} lift`;
    const setSuffix = day.workingSets > 0 ? ` (${day.workingSets} sets)` : '';
    parts.push(`Lift: ${names}${setSuffix}`);
  }
  if (day.runCount > 0) {
    const names = day.runTitles.length > 0 ? day.runTitles.join(', ') : `${day.runCount} run`;
    const distSuffix =
      day.runDistanceMeters > 0 ? ` (${formatDistanceMeters(day.runDistanceMeters, runUnit)})` : '';
    parts.push(`Run: ${names}${distSuffix}`);
  }
  if (day.mobilityCount > 0) {
    const names =
      day.mobilityTitles.length > 0
        ? day.mobilityTitles.join(', ')
        : `${day.mobilityCount} mobility`;
    parts.push(`Mobility: ${names}`);
  }
  if ((day.ptCount ?? 0) > 0) {
    const names =
      day.ptTitles && day.ptTitles.length > 0
        ? day.ptTitles.join(', ')
        : `${day.ptCount} PT`;
    parts.push(`PT: ${names}`);
  }

  return parts.join(' · ');
}

/**
 * Summarizes logged activity counts across the heatmap footer.
 */
export function formatHeatmapTotals(stats: ConsistencyStats, showRuns: boolean): string {
  const parts: string[] = [];
  if (stats.totalLifts > 0) {
    parts.push(`${stats.totalLifts} ${stats.totalLifts === 1 ? 'lift' : 'lifts'}`);
  }
  if ((showRuns || stats.totalRuns > 0) && stats.totalRuns > 0) {
    parts.push(`${stats.totalRuns} ${stats.totalRuns === 1 ? 'run' : 'runs'}`);
  }
  if (stats.totalMobility > 0) {
    parts.push(`${stats.totalMobility} mobility`);
  }
  if ((stats.totalPt ?? 0) > 0) {
    parts.push(`${stats.totalPt} PT`);
  }

  if (parts.length === 0) {
    return '0 logged sessions';
  }
  return parts.join(' · ');
}
