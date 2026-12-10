import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_RUN_PLANS,
  SAMPLE_PARTNER_PLAN_JSON,
} from '../../data/runPlans';
import {
  applySavedWeekRoutineToWeek,
  buildSavedWeekRoutineFromWeek,
  computeBlockMileageSeries,
  copyPreviousWeekRuns,
  getActivePlanProgress,
  getRemovablePlanWorkoutIds,
  instantiateRunPlan,
  isPlanBlockWorkout,
  parseAndValidateFoundryPlanJson,
  scaleNodesForDistanceUnit,
  shiftActiveRunPlanDates,
} from '../runPlans';
import { buildPaceProfileFromThreshold } from '../runningZones';
import type { PlannedWorkout } from '../../types/running';

describe('curated built-in race plans & runPlans engine', () => {
  const paceProfile = buildPaceProfileFromThreshold(270);

  it('ships 8 complete curated plans across 5K, 10K, Half, and Marathon (Base + Performance)', () => {
    expect(BUILT_IN_RUN_PLANS).toHaveLength(8);

    const expectedCounts: Record<string, number> = {
      '5k': 8,
      '10k': 10,
      half: 12,
      marathon: 16,
    };

    for (const plan of BUILT_IN_RUN_PLANS) {
      expect(plan.schemaVersion).toBe('foundry-plan/v1');
      expect(plan.weeks).toHaveLength(expectedCounts[plan.distance]);
      const finalWeek = plan.weeks[plan.weeks.length - 1];
      const hasRaceDay = finalWeek.days.some((d) => d.priority === 'race');
      expect(hasRaceDay).toBe(true);
      for (const week of plan.weeks) {
        expect(week.days.length).toBeGreaterThanOrEqual(3);
        for (const day of week.days) {
          expect(day.steps.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('anchors backwards from Race Date, trims earlier base weeks when Race Day is closer, and respects Long Run day', () => {
    const plan5k = BUILT_IN_RUN_PLANS.find((p) => p.id === 'foundry-5k-base')!;
    const completedRun: PlannedWorkout = {
      id: 'done-1',
      scheduledDate: '2026-12-12',
      sport: 'run',
      title: 'Already Done Run',
      notes: '',
      status: 'completed',
      updatedAt: '2026-12-10T12:00:00Z',
    };
    const oldPlannedRun: PlannedWorkout = {
      id: 'old-future-1',
      scheduledDate: '2026-12-19',
      sport: 'run',
      title: 'Old Planned Run',
      notes: '',
      status: 'planned',
      updatedAt: '2026-12-10T12:00:00Z',
    };

    // Today = Thu Dec 10, Race Date = Sat Jan 9 (less than 8 full weeks -> trims early base weeks!)
    const result = instantiateRunPlan({
      plan: plan5k,
      raceDate: '2027-01-09',
      raceName: 'Frostbite 5K',
      longRunDay: 5, // Saturday instead of Sunday
      unit: 'mi',
      paceProfile,
      existingWorkouts: [completedRun, oldPlannedRun],
      conflictMode: 'replace',
      todayDateStr: '2026-12-10',
    });

    expect(result.trimmedWeeks).toBeGreaterThan(0);
    expect(result.activePlan.raceName).toBe('Frostbite 5K');
    expect(result.activePlan.raceDate).toBe('2027-01-09');
    // Completed runs are NEVER scheduled for deletion when replacing future planned runs
    expect(result.workoutIdsToDelete).toEqual(['old-future-1']);

    const raceEvent = result.workoutsToUpsert.find((w) => w.priority === 'race');
    expect(raceEvent?.scheduledDate).toBe('2027-01-09');
    expect(raceEvent?.title).toBe('Frostbite 5K');

    // Non-race-week Long Run should be placed on Saturday (getDay() === 6)
    const longRuns = result.workoutsToUpsert.filter(
      (w) => w.priority === 'long_run'
    );
    expect(longRuns.length).toBeGreaterThan(0);
    for (const lr of longRuns) {
      const dayOfWeek = new Date(`${lr.scheduledDate}T12:00:00`).getDay();
      expect(dayOfWeek).toBe(6); // Saturday
    }
  });

  it('converts mile road distances to rounded km while keeping meter track repeats untouched', () => {
    const plan5kPerf = BUILT_IN_RUN_PLANS.find((p) => p.id === 'foundry-5k-perf')!;
    const cruiseWeek = plan5kPerf.weeks[0];
    const cruiseDay = cruiseWeek.days.find((d) => d.runCategory === 'workout')!;
    const scaled = scaleNodesForDistanceUnit(cruiseDay.steps, 'km');

    expect(scaled[0].kind).toBe('step');
    if (scaled[0].kind === 'step') {
      expect(scaled[0].durationUnit).toBe('km');
      expect(scaled[0].durationValue).toBe(2.5); // 1.5 mi -> 2.41 km -> 2.5 km
    }
    expect(scaled[1].kind).toBe('repeat');
    if (scaled[1].kind === 'repeat') {
      expect(scaled[1].steps[0].durationUnit).toBe('m');
      expect(scaled[1].steps[0].durationValue).toBe(1000);
    }
  });

  it('shifts an active race block cleanly and preserves completed runs on removal', () => {
    const plan = BUILT_IN_RUN_PLANS[0];
    const imported = instantiateRunPlan({
      plan,
      raceDate: '2027-02-28',
      raceName: 'Winter 5K',
      longRunDay: 6,
      unit: 'mi',
      paceProfile,
      existingWorkouts: [],
      conflictMode: 'keep',
      todayDateStr: '2026-12-10',
    });

    const progress = getActivePlanProgress(imported.activePlan, '2026-12-10');
    expect(progress.totalWeeks).toBe(8);
    expect(progress.daysUntilRace).toBeGreaterThan(0);

    // Mark first workout as completed before shifting/removing
    const updatedList = imported.workoutsToUpsert.map((w, idx) =>
      idx === 0 ? { ...w, status: 'completed' as const } : w
    );

    const shifted = shiftActiveRunPlanDates(
      updatedList,
      imported.activePlan,
      '2027-03-07'
    );
    expect(shifted.deltaDays).toBe(7);
    expect(shifted.nextActivePlan.raceDate).toBe('2027-03-07');
    expect(shifted.workoutsToUpsert.length).toBe(updatedList.length - 1);

    const removableIds = getRemovablePlanWorkoutIds(
      updatedList,
      imported.activePlan.blockId
    );
    expect(removableIds).toHaveLength(updatedList.length - 1);
    expect(removableIds).not.toContain(updatedList[0].id);
    expect(isPlanBlockWorkout(updatedList[0].id, imported.activePlan.blockId)).toBe(
      true
    );
  });

  it('copies previous week runs, saves/applies week routines, and computes mileage series', () => {
    const existing: PlannedWorkout[] = [
      {
        id: 'w1-mon',
        scheduledDate: '2026-12-07',
        sport: 'run',
        title: 'Easy 4 mi',
        notes: '',
        status: 'completed',
        runCategory: 'easy',
        priority: 'easy',
        estimatedDistanceMeters: 6437,
        estimatedDurationSec: 2100,
        steps: [
          {
            kind: 'step',
            id: 's1',
            intensity: 'active',
            durationType: 'distance',
            durationValue: 4,
            durationUnit: 'mi',
            target: { type: 'pace_zone', paceZone: 'easy' },
          },
        ],
        updatedAt: '2026-12-07T12:00:00Z',
      },
      {
        id: 'w1-sat',
        scheduledDate: '2026-12-12',
        sport: 'run',
        title: 'Long Run 8 mi',
        notes: '',
        status: 'planned',
        runCategory: 'long_run',
        priority: 'long_run',
        estimatedDistanceMeters: 12874,
        estimatedDurationSec: 4200,
        steps: [
          {
            kind: 'step',
            id: 's2',
            intensity: 'active',
            durationType: 'distance',
            durationValue: 8,
            durationUnit: 'mi',
            target: { type: 'pace_zone', paceZone: 'easy' },
          },
        ],
        updatedAt: '2026-12-07T12:00:00Z',
      },
    ];

    const copied = copyPreviousWeekRuns({
      plannedWorkouts: existing,
      targetWeekStart: '2026-12-14',
      overwriteConflicts: false,
    });
    expect(copied.copiedCount).toBe(2);
    expect(copied.workoutsToUpsert.map((w) => w.scheduledDate)).toEqual([
      '2026-12-14',
      '2026-12-19',
    ]);
    expect(copied.workoutsToUpsert.every((w) => w.status === 'planned')).toBe(true);

    const routine = buildSavedWeekRoutineFromWeek(
      'Base 12mpw',
      existing,
      '2026-12-07'
    );
    expect(routine.name).toBe('Base 12mpw');
    expect(routine.items).toHaveLength(2);
    expect(routine.items.map((i) => i.dayOfWeek)).toEqual([0, 5]);

    const applied = applySavedWeekRoutineToWeek({
      routine,
      targetWeekStart: '2026-12-21',
      existingWorkouts: [],
      paceProfile,
      overwriteConflicts: false,
    });
    expect(applied.appliedCount).toBe(2);
    expect(applied.workoutsToUpsert.map((w) => w.scheduledDate)).toEqual([
      '2026-12-21',
      '2026-12-26',
    ]);

    const series = computeBlockMileageSeries({
      plannedWorkouts: [...existing, ...copied.workoutsToUpsert],
      stravaRuns: [],
      anchorWeekStart: '2026-12-14',
      windowWeeks: 6,
    });
    expect(series).toHaveLength(6);
    expect(series[0].plannedMeters).toBeGreaterThan(19000);
    expect(series[1].isCurrent).toBe(true);
  });

  it('validates foundry-plan/v1 partner JSON payloads and rejects malformed inputs cleanly', () => {
    const valid = parseAndValidateFoundryPlanJson(SAMPLE_PARTNER_PLAN_JSON);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.plan.provider.name).toBe('Midwest Distance Collective');
      expect(valid.plan.weeks).toHaveLength(4);
    }

    const badSchema = parseAndValidateFoundryPlanJson(
      JSON.stringify({ schemaVersion: 'unknown', name: 'Bad' })
    );
    expect(badSchema.ok).toBe(false);

    const badSyntax = parseAndValidateFoundryPlanJson('{not valid json');
    expect(badSyntax.ok).toBe(false);
  });
});
