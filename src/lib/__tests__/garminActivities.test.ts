import { describe, expect, it } from 'vitest';
import type { PlannedWorkout } from '../../types/running';
import type { StravaRunSummary } from '../../types/workout';
import {
  mapGarminActivitiesToRunSummaries,
  mergeStravaAndGarminRuns,
  toGarminSyntheticActivityId,
} from '../garminClient';
import {
  getEnduranceActivityExternalUrl,
  isGarminActivityId,
  isGarminRunSummary,
  matchStravaRunsToPlannedWorkouts,
} from '../stravaPlanMatch';

describe('garmin activities client & matching', () => {
  it('converts numeric and string Garmin activity IDs into negative synthetic IDs', () => {
    expect(toGarminSyntheticActivityId('123456789')).toBe(-123456789);
    expect(isGarminActivityId(-123456789)).toBe(true);
    expect(isGarminActivityId(123456789)).toBe(false);

    const hashed = toGarminSyntheticActivityId('garmin-abc-uuid');
    expect(hashed).toBeLessThan(0);
    expect(hashed).toBe(toGarminSyntheticActivityId('garmin-abc-uuid'));
  });

  it('maps Garmin run & cycling rows and skips non-endurance strength rows', () => {
    const mapped = mapGarminActivitiesToRunSummaries([
      {
        garmin_activity_id: '555001',
        activity_type: 'TRAIL_RUNNING',
        name: 'Morning Trail Run',
        start_time_sec: 1798462800,
        duration_sec: 2700,
        distance_meters: 8047,
        average_hr: 148,
        max_hr: 168,
        elevation_gain_meters: 120,
      },
      {
        garmin_activity_id: '555002',
        activity_type: 'INDOOR_CYCLING',
        name: 'Zwift Tempo',
        start_time_sec: 1798376400,
        duration_sec: 3600,
        distance_meters: 32000,
        average_hr: 152,
        max_hr: 175,
        elevation_gain_meters: 250,
        raw_summary: { averagePowerInWatts: 215 },
      },
      {
        garmin_activity_id: '555003',
        activity_type: 'STRENGTH_TRAINING',
        name: 'Upper Push',
        start_time_sec: 1798290000,
        duration_sec: 2400,
        distance_meters: 0,
        average_hr: 118,
        max_hr: 145,
        elevation_gain_meters: null,
      },
    ]);

    expect(mapped).toHaveLength(2);
    expect(mapped[0].id).toBe(-555001);
    expect(mapped[0].sportType).toBe('TrailRun');
    expect(mapped[0].source).toBe('garmin');
    expect(isGarminRunSummary(mapped[0])).toBe(true);
    expect(mapped[1].sportType).toBe('VirtualRide');
    expect(mapped[1].averageWatts).toBe(215);

    expect(getEnduranceActivityExternalUrl(mapped[0])).toEqual({
      provider: 'Garmin',
      url: 'https://connect.garmin.com/modern/activity/555001',
    });
    expect(getEnduranceActivityExternalUrl(-555001)).toEqual({
      provider: 'Garmin',
      url: 'https://connect.garmin.com/modern/activity/555001',
    });
    expect(getEnduranceActivityExternalUrl(999111)).toEqual({
      provider: 'Strava',
      url: 'https://www.strava.com/activities/999111',
    });
  });

  it('deduplicates Garmin runs matching Strava runs within 10 min and 10% distance', () => {
    const stravaRun: StravaRunSummary = {
      id: 999111,
      name: 'Easy Run (Strava)',
      sportType: 'Run',
      startDate: '2026-12-28T13:00:00.000Z',
      distanceMeters: 8047,
      movingTimeSec: 2600,
      elapsedTimeSec: 2650,
      elevationGainMeters: 40,
      sufferScore: null,
      averageHeartrate: 145,
      workoutType: null,
    };
    const garminDup: StravaRunSummary = {
      ...stravaRun,
      id: -555001,
      name: 'Easy Run (Garmin)',
      startDate: '2026-12-28T13:02:00.000Z',
      distanceMeters: 8100,
      source: 'garmin',
      garminActivityId: '555001',
    };
    const garminOnly: StravaRunSummary = {
      ...stravaRun,
      id: -555099,
      name: 'Solo Garmin Shakeout',
      startDate: '2026-12-27T13:00:00.000Z',
      distanceMeters: 4800,
      source: 'garmin',
      garminActivityId: '555099',
    };

    const merged = mergeStravaAndGarminRuns([stravaRun], [garminDup, garminOnly]);
    expect(merged.map((r) => r.id)).toEqual([999111, -555099]);
  });

  it('matches negative synthetic Garmin IDs onto planned workouts and tracks them as linked', () => {
    const garminRun: StravaRunSummary = {
      id: -555099,
      name: 'Garmin Tempo',
      sportType: 'Run',
      startDate: '2026-12-28T14:00:00.000Z',
      distanceMeters: 8000,
      movingTimeSec: 2400,
      elapsedTimeSec: 2400,
      elevationGainMeters: 20,
      sufferScore: null,
      averageHeartrate: 155,
      workoutType: null,
      source: 'garmin',
      garminActivityId: '555099',
    };
    const planned: PlannedWorkout = {
      id: 'pw-1',
      scheduledDate: '2026-12-28',
      sport: 'run',
      title: 'Tempo 5 mi',
      notes: '',
      status: 'planned',
      estimatedDistanceMeters: 8047,
      updatedAt: '2026-12-28T10:00:00Z',
    };

    const matches = matchStravaRunsToPlannedWorkouts([planned], [garminRun]);
    expect(matches).toHaveLength(1);
    expect(matches[0].status).toBe('completed');
    expect(matches[0].completedStravaActivityId).toBe(-555099);

    // Already linked with negative ID should not match again
    const again = matchStravaRunsToPlannedWorkouts(matches, [garminRun]);
    expect(again).toHaveLength(0);
  });
});
