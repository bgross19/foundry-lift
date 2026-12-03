# Foundry Hybrid Schema & Canonical Workout Specification

This document defines the canonical TypeScript/JSON workout format, multi-target watch compilation rules, and Phase 1–2 Supabase Postgres + Row-Level Security (RLS) architecture.

---

## 1. Canonical Structured Run Workout (`RunWorkoutNode[]`)

Foundry stores planned running workouts in `planned_workouts.steps` (`jsonb`) as an ordered array of `RunWorkoutNode` elements: either a single `RunLeafStep` (`kind: 'step'`) or a bounded repeat container (`kind: 'repeat'`).

```ts
export type RunStepDistanceUnit = 'mi' | 'km' | 'm';
export type RunStepDurationType = 'distance' | 'time' | 'open';
export type RunStepIntensity = 'warmup' | 'active' | 'recovery' | 'rest' | 'cooldown';
export type PaceZoneId = 'easy' | 'marathon' | 'threshold' | 'interval' | 'repetition';
export type RunTargetType = 'open' | 'pace_zone' | 'pace_range' | 'hr_zone' | 'hr_range' | 'rpe';

export interface RunLeafStep {
  kind: 'step';
  id: string;
  label?: string;
  intensity: RunStepIntensity;
  durationType: RunStepDurationType;
  durationValue?: number;          // meters/km/mi if 'distance'; seconds if 'time'
  durationUnit?: RunStepDistanceUnit;
  target: {
    type: RunTargetType;
    paceZone?: PaceZoneId;
    fastSecPerKm?: number;         // Lower sec/km = faster speed ceiling
    slowSecPerKm?: number;         // Higher sec/km = slower speed floor
    hrZone?: number;               // 1..5
    hrLowBpm?: number;
    hrHighBpm?: number;
    rpeMin?: number;               // 1..10
    rpeMax?: number;
  };
  notes?: string;
}

export interface RunRepeatBlock {
  kind: 'repeat';
  id: string;
  repeatCount: number;             // >= 2 (e.g., 6 x [800m + 400m recovery])
  steps: RunLeafStep[];
}
```

### Why `sec/km` internally?
- Every distance unit (`mi`, `km`, `m`) converts cleanly without floating-point drift at render time:
  - `1 mi = 1609.344 m`
  - `1 km = 1000 m`
  - Garmin FIT speed targets use `m/s` (`1000 / secPerKm`) scaled by `1000`.
- Storing paces in `sec/km` lets a coach write a workout once (using zones or km/mi) while athletes view paces in whichever unit they prefer (`mi` or `km`).

---

## 2. Multi-Target Compilation Matrix

| Canonical Step / Target | Garmin `.fit` `WORKOUT_STEP` (Phase 1A) | Intervals.icu DSL (Phase 1B) | Garmin Training API JSON (Phase 3) | Apple `WorkoutKit` (Phase 3 iOS) |
|---|---|---|---|---|
| `durationType: 'distance'` | `durationType: 'distance'`, `durationValue: Math.round(meters * 100)` | `800mtr`, `1km`, `1.5mi` | `endCondition: 'DISTANCE'`, `endConditionValue: meters` | `WorkoutGoal.distance(...)` |
| `durationType: 'time'` | `durationType: 'time'`, `durationValue: Math.round(sec * 1000)` | `90s`, `20m` | `endCondition: 'TIME'`, `endConditionValue: sec` | `WorkoutGoal.time(...)` |
| `durationType: 'open'` | `durationType: 'open'` | Press-lap step note | `endCondition: 'LAP_BUTTON'` | `WorkoutGoal.open` |
| `repeat` (`N` × child steps) | Child `WORKOUT_STEP`s + trailing `{ durationType: 'repeatUntilStepsCmplt', durationValue: startIndex, targetValue: N }` | `6x` block | `RepeatGroupDTO` (`numberOfIterations: N`) | `IntervalBlock(iterations: N)` |
| `pace_zone` / `pace_range` | `targetType: 'speed'`, `targetValue: 0`, `customTargetValueLow: m/s_slow * 1000`, `customTargetValueHigh: m/s_fast * 1000` | `6:45-7:00 Pace` or `% pace` | `targetType: 'PACE'`, `targetValueOne`/`Two` (m/s) | `.pace(.range(fast...slow))` |
| `hr_zone` (`Z1..Z5`) | `targetType: 'heartRate'`, `targetValue: zone` | `Z2 HR` | `targetType: 'HEART_RATE_ZONE'`, `zoneNumber: zone` | `.heartRate(.zone(zone))` |
| `hr_range` (`low..high` bpm) | `targetType: 'heartRate'`, `targetValue: 0`, `customTargetValueLow: low + 100`, `customTargetValueHigh: high + 100` | `145-155bpm` | `targetType: 'HEART_RATE'`, `targetValueOne`/`Two` | `.heartRate(.range(low...high))` |
| `rpe` / `open` | `targetType: 'open'`, RPE noted in step `notes` | `RPE 7-8` / free text | `targetType: 'NO_TARGET'`, `description` | `.open` + display title |

---

## 3. Supabase Schema Evolution

### Phase 1A (Implemented in `004_planned_workouts.sql`)
- `public.planned_workouts`: Athlete-owned planned `run` / `strength` / `mobility` workouts keyed by `id`, indexed on `(user_id, scheduled_date)`, protected with strict owner RLS (`(select auth.uid()) = user_id`).

### Phase 2 (Planned Coach & Team Extensions)
Future migration `005_coach_workspace.sql` extends Supabase with multi-tenant coach/athlete access:

1. **`public.coach_profiles`**:
   - `user_id uuid primary key references auth.users(id) on delete cascade`
   - `display_name text not null`, `organization text`, `coaching_bio text`
2. **`public.coach_athlete_links`**:
   - `id uuid primary key default gen_random_uuid()`
   - `coach_id uuid not null references auth.users(id) on delete cascade`
   - `athlete_id uuid references auth.users(id) on delete cascade`
   - `invite_code text unique not null`
   - `status text not null check (status in ('pending', 'active', 'revoked'))`
   - **RLS**: Coaches can read/write links where `coach_id = (select auth.uid())`; athletes can accept/revoke links where `athlete_id = (select auth.uid())`.
3. **`public.training_groups` & `public.training_group_members`**:
   - Allows coaches to organize marathon cohorts or XC/Track pace groups and prescribe workouts in one action.
4. **`public.plan_templates`**:
   - Reusable multi-week hybrid templates storing `weeks`, canonical run workouts (`jsonb`), and strength day prescriptions with relative `(week_index, weekday)` offsets.
5. **Prescribed `planned_workouts` columns**:
   - Add nullable `coach_id uuid`, `group_id uuid`, `coach_comment text`, `athlete_comment text`, and `rpe integer` to `planned_workouts`.
   - Extend `planned_workouts` RLS SELECT/INSERT/UPDATE policies with an `EXISTS` check against `coach_athlete_links` where `coach_id = (select auth.uid()) and athlete_id = planned_workouts.user_id and status = 'active'`.
