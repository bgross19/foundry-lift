import { describe, expect, it } from 'vitest';
import type { ConsistencyStats, HeatmapDay } from '../../engine/freshness';
import {
  formatHeatmapDayDetail,
  formatHeatmapTotals,
  getHeatmapCellVisual,
  HEATMAP_ACTIVITY_META,
} from '../consistencyVisual';

function makeDay(overrides: Partial<HeatmapDay> = {}): HeatmapDay {
  return {
    dateKey: '2026-12-05',
    count: 0,
    liftCount: 0,
    runCount: 0,
    mobilityCount: 0,
    activities: [],
    workingSets: 0,
    titles: [],
    liftTitles: [],
    runTitles: [],
    mobilityTitles: [],
    runDistanceMeters: 0,
    isToday: false,
    isFuture: false,
    ...overrides,
  };
}

describe('consistencyVisual helpers', () => {
  it('computes visual modes across future, empty, single, dual diagonal split, and 3-way tri-diagonal days', () => {
    expect(getHeatmapCellVisual(makeDay({ isFuture: true })).mode).toBe('future');
    expect(getHeatmapCellVisual(makeDay()).mode).toBe('empty');

    const runOnly = getHeatmapCellVisual(
      makeDay({
        count: 1,
        runCount: 1,
        activities: ['run'],
        runTitles: ['Tempo Run'],
        titles: ['Tempo Run'],
      })
    );
    expect(runOnly.mode).toBe('single');
    expect(runOnly.colors).toEqual([HEATMAP_ACTIVITY_META.run.color]);

    const dual = getHeatmapCellVisual(
      makeDay({
        count: 2,
        liftCount: 1,
        mobilityCount: 1,
        activities: ['lift', 'mobility'],
        liftTitles: ['Push'],
        mobilityTitles: ['Hip Flow'],
        titles: ['Push', 'Hip Flow'],
      })
    );
    expect(dual.mode).toBe('diagonal_split');
    expect(dual.colors).toEqual([
      HEATMAP_ACTIVITY_META.lift.color,
      HEATMAP_ACTIVITY_META.mobility.color,
    ]);

    const triple = getHeatmapCellVisual(
      makeDay({
        count: 3,
        liftCount: 1,
        runCount: 1,
        mobilityCount: 1,
        activities: ['lift', 'run', 'mobility'],
        liftTitles: ['Legs'],
        runTitles: ['Easy 5k'],
        mobilityTitles: ['Mobility'],
        titles: ['Legs', 'Easy 5k', 'Mobility'],
      })
    );
    expect(triple.mode).toBe('tri_diagonal');
    expect(triple.colors).toEqual([
      HEATMAP_ACTIVITY_META.lift.color,
      HEATMAP_ACTIVITY_META.run.color,
      HEATMAP_ACTIVITY_META.mobility.color,
    ]);
  });

  it('formats day breakdown and footer totals cleanly across single, dual, and triple activity days', () => {
    expect(formatHeatmapDayDetail(makeDay(), 'mi')).toBe('Rest day');

    const tripleDay = makeDay({
      count: 3,
      liftCount: 1,
      runCount: 1,
      mobilityCount: 1,
      activities: ['lift', 'run', 'mobility'],
      workingSets: 12,
      runDistanceMeters: 8047,
      liftTitles: ['Push'],
      runTitles: ['Easy Run'],
      mobilityTitles: ['Stretching & Mobility'],
      titles: ['Push', 'Easy Run', 'Stretching & Mobility'],
    });
    expect(formatHeatmapDayDetail(tripleDay, 'mi')).toBe(
      'Lift: Push (12 sets) · Run: Easy Run (5 mi) · Mobility: Stretching & Mobility'
    );

    const emptyStats: ConsistencyStats = {
      weeks: [],
      currentWeeklyStreak: 0,
      longestWeeklyStreak: 0,
      totalWorkouts: 0,
      totalLifts: 0,
      totalRuns: 0,
      totalMobility: 0,
    };
    expect(formatHeatmapTotals(emptyStats, true)).toBe('0 logged sessions');

    const activeStats: ConsistencyStats = {
      ...emptyStats,
      totalWorkouts: 15,
      totalLifts: 12,
      totalRuns: 8,
      totalMobility: 3,
    };
    expect(formatHeatmapTotals(activeStats, true)).toBe('12 lifts · 8 runs · 3 mobility');
    expect(formatHeatmapTotals({ ...activeStats, totalRuns: 0 }, false)).toBe(
      '12 lifts · 3 mobility'
    );
  });
});
