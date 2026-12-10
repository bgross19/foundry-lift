import type {
  FoundryRunPlanV1,
  PaceZoneId,
  RaceDistanceKey,
  RunCategory,
  RunLeafStep,
  RunPlanDaySpec,
  RunPlanPhase,
  RunPlanProvider,
  RunPlanWeekSpec,
  RunPriority,
  RunWorkoutNode,
} from '../types/running';

export const FOUNDRY_PLAN_PROVIDER: RunPlanProvider = {
  id: 'foundry',
  name: 'Foundry Training',
  tagline: 'Adaptive hybrid strength & distance programming',
  badgeLabel: 'Built-In',
  websiteUrl: 'https://foundrylift.com/',
};

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}

function paceStep(
  label: string,
  intensity: RunLeafStep['intensity'],
  miles: number,
  zone: PaceZoneId
): RunLeafStep {
  return {
    kind: 'step',
    id: nextId('rpstep'),
    label,
    intensity,
    durationType: 'distance',
    durationValue: Number(miles.toFixed(2)),
    durationUnit: 'mi',
    target: { type: 'pace_zone', paceZone: zone },
  };
}

function easyDay(dayOfWeek: number, miles: number, notes = ''): RunPlanDaySpec {
  const title = `Easy ${miles} mi`;
  return {
    dayOfWeek,
    title,
    runCategory: 'easy',
    priority: 'easy',
    notes: notes || 'Conversational aerobic pace. Keep effort relaxed alongside lifting.',
    steps: [paceStep('Easy Aerobic', 'active', miles, 'easy')],
  };
}

function recoveryDay(dayOfWeek: number, miles: number): RunPlanDaySpec {
  return {
    dayOfWeek,
    title: `Shakeout + Strides (${miles} mi)`,
    runCategory: 'recovery',
    priority: 'easy',
    notes: 'Easy aerobic mileage followed by 4 × 15s smooth strides on full recovery.',
    steps: [
      paceStep('Easy Aerobic', 'active', Number(Math.max(1.5, miles - 0.5).toFixed(1)), 'easy'),
      {
        kind: 'repeat',
        id: nextId('rprep'),
        repeatCount: 4,
        steps: [
          {
            kind: 'step',
            id: nextId('rpstep'),
            label: 'Fast Relaxed Stride',
            intensity: 'active',
            durationType: 'time',
            durationValue: 15,
            target: { type: 'pace_zone', paceZone: 'repetition' },
          },
          {
            kind: 'step',
            id: nextId('rpstep'),
            label: 'Walk / Easy Jog',
            intensity: 'recovery',
            durationType: 'time',
            durationValue: 45,
            target: { type: 'open' },
          },
        ],
      },
    ],
  };
}

function longRunDay(
  dayOfWeek: number,
  miles: number,
  finishFastMiles = 0,
  zone: PaceZoneId = 'marathon'
): RunPlanDaySpec {
  const steps: RunWorkoutNode[] =
    finishFastMiles > 0 && finishFastMiles < miles
      ? [
          paceStep(
            'Aerobic Base',
            'active',
            Number((miles - finishFastMiles).toFixed(1)),
            'easy'
          ),
          paceStep(
            `${zone === 'threshold' ? 'Threshold' : 'Marathon Pace'} Finish`,
            'active',
            Number(finishFastMiles.toFixed(1)),
            zone
          ),
        ]
      : [paceStep('Long Run Aerobic', 'active', miles, 'easy')];

  return {
    dayOfWeek,
    title:
      finishFastMiles > 0
        ? `Progression Long Run (${miles} mi)`
        : `Long Run (${miles} mi)`,
    runCategory: 'long_run',
    priority: 'long_run',
    notes:
      finishFastMiles > 0
        ? `Settle into easy rhythm, then close the final ${finishFastMiles} mi steady.`
        : 'Steady endurance effort. Fuel & hydrate early on longer builds.',
    steps,
  };
}

function tempoRunDay(
  dayOfWeek: number,
  tempoMiles: number,
  warmupMiles = 1.5,
  cooldownMiles = 1
): RunPlanDaySpec {
  return {
    dayOfWeek,
    title: `Threshold Tempo (${tempoMiles} mi @ T)`,
    runCategory: 'tempo',
    priority: 'key',
    notes: 'Controlled comfortably-hard threshold effort — stay smooth, not all-out.',
    steps: [
      paceStep('Warmup', 'warmup', warmupMiles, 'easy'),
      paceStep('Threshold Tempo', 'active', tempoMiles, 'threshold'),
      paceStep('Cooldown', 'cooldown', cooldownMiles, 'easy'),
    ],
  };
}

function cruiseIntervalDay(
  dayOfWeek: number,
  reps: number,
  repMeters = 1000,
  recoverySec = 90
): RunPlanDaySpec {
  return {
    dayOfWeek,
    title: `Cruise Intervals (${reps} × ${repMeters}m)`,
    runCategory: 'workout',
    priority: 'key',
    notes: 'Lactate threshold cruise reps on short recovery to build sustained speed.',
    steps: [
      paceStep('Warmup', 'warmup', 1.5, 'easy'),
      {
        kind: 'repeat',
        id: nextId('rprep'),
        repeatCount: reps,
        steps: [
          {
            kind: 'step',
            id: nextId('rpstep'),
            label: `${repMeters}m @ Threshold`,
            intensity: 'active',
            durationType: 'distance',
            durationValue: repMeters,
            durationUnit: 'm',
            target: { type: 'pace_zone', paceZone: 'threshold' },
          },
          {
            kind: 'step',
            id: nextId('rpstep'),
            label: 'Jog Recovery',
            intensity: 'recovery',
            durationType: 'time',
            durationValue: recoverySec,
            target: { type: 'open' },
          },
        ],
      },
      paceStep('Cooldown', 'cooldown', 1, 'easy'),
    ],
  };
}

function trackIntervalDay(
  dayOfWeek: number,
  reps: number,
  repMeters: number,
  zone: 'interval' | 'repetition' = 'interval',
  recoverySec = 120
): RunPlanDaySpec {
  const label = zone === 'repetition' ? 'R Pace' : 'VO2max';
  return {
    dayOfWeek,
    title: `Track Intervals (${reps} × ${repMeters}m)`,
    runCategory: 'workout',
    priority: 'key',
    notes: `Hit smooth ${label} splits with controlled recoveries.`,
    steps: [
      paceStep('Warmup', 'warmup', 1.5, 'easy'),
      {
        kind: 'repeat',
        id: nextId('rprep'),
        repeatCount: reps,
        steps: [
          {
            kind: 'step',
            id: nextId('rpstep'),
            label: `${repMeters}m @ ${label}`,
            intensity: 'active',
            durationType: 'distance',
            durationValue: repMeters,
            durationUnit: 'm',
            target: { type: 'pace_zone', paceZone: zone },
          },
          {
            kind: 'step',
            id: nextId('rpstep'),
            label: 'Jog Recovery',
            intensity: 'recovery',
            durationType: 'time',
            durationValue: recoverySec,
            target: { type: 'open' },
          },
        ],
      },
      paceStep('Cooldown', 'cooldown', 1, 'easy'),
    ],
  };
}

function marathonPaceDay(dayOfWeek: number, steadyMiles: number): RunPlanDaySpec {
  return {
    dayOfWeek,
    title: `Steady Marathon Rhythm (${steadyMiles} mi @ M)`,
    runCategory: 'tempo',
    priority: 'key',
    notes: 'Lock into goal marathon rhythm to practice economy under mild fatigue.',
    steps: [
      paceStep('Warmup', 'warmup', 1.5, 'easy'),
      paceStep('Marathon Pace', 'active', steadyMiles, 'marathon'),
      paceStep('Cooldown', 'cooldown', 1, 'easy'),
    ],
  };
}

function raceDaySpec(
  dayOfWeek: number,
  distance: RaceDistanceKey,
  label: string,
  miles: number,
  zone: PaceZoneId
): RunPlanDaySpec {
  const steps: RunWorkoutNode[] =
    distance === '5k' || distance === '10k'
      ? [
          paceStep('Race Warmup + Strides', 'warmup', 1, 'easy'),
          paceStep(`${label} Race Effort`, 'active', miles, zone),
        ]
      : [paceStep(`${label} Race Effort`, 'active', miles, zone)];

  return {
    dayOfWeek,
    title: `${label} Race Day`,
    runCategory: 'race',
    priority: 'race',
    notes: `Goal ${label}! Trust your taper and execute steady early splits.`,
    steps,
  };
}

function buildWeeks(
  specs: Array<{
    phase: RunPlanPhase;
    focusNote: string;
    days: RunPlanDaySpec[];
  }>
): RunPlanWeekSpec[] {
  return specs.map((spec, idx) => ({
    weekNumber: idx + 1,
    phase: spec.phase,
    focusNote: spec.focusNote,
    days: spec.days,
  }));
}

function makeWeek(
  phase: RunPlanPhase,
  focusNote: string,
  days: RunPlanDaySpec[]
): { phase: RunPlanPhase; focusNote: string; days: RunPlanDaySpec[] } {
  return { phase, focusNote, days };
}

// ---------- 1. 5K Finisher / Base (8 weeks) ----------
const plan5kBase: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-5k-base',
  name: '5K Finisher & Aerobic Base',
  distance: '5k',
  level: 'base',
  weeksCount: 8,
  daysPerWeek: 4,
  peakWeeklyMiles: 18,
  summary:
    'Ideal for hybrid lifters building toward their first 5K or returning consistently with 3–4 manageable runs per week.',
  tags: ['Beginner-Friendly', '4 Days/Wk', 'Hybrid Safe'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Establish easy aerobic rhythm alongside lifting', [
      easyDay(0, 2.5),
      easyDay(2, 2.5),
      recoveryDay(4, 2.5),
      longRunDay(6, 3.5),
    ]),
    makeWeek('Base', 'Add gentle strides for running economy', [
      easyDay(0, 3),
      recoveryDay(2, 3),
      easyDay(4, 2.5),
      longRunDay(6, 4),
    ]),
    makeWeek('Build', 'Introduce short crisp 400m repeats', [
      easyDay(0, 3),
      trackIntervalDay(2, 4, 400, 'interval', 120),
      easyDay(4, 2.5),
      longRunDay(6, 4.5),
    ]),
    makeWeek('Cutback', 'Consolidation recovery week before peak build', [
      easyDay(0, 2.5),
      recoveryDay(2, 2.5),
      easyDay(4, 2.5),
      longRunDay(6, 3.5),
    ]),
    makeWeek('Build', 'Short threshold tempo work for 5K stamina', [
      easyDay(0, 3),
      tempoRunDay(2, 2, 1, 1),
      easyDay(4, 3),
      longRunDay(6, 5),
    ]),
    makeWeek('Peak', 'Peak volume & 600m VO2max rhythm', [
      easyDay(0, 3.5),
      trackIntervalDay(2, 5, 600, 'interval', 120),
      recoveryDay(4, 3),
      longRunDay(6, 5.5),
    ]),
    makeWeek('Taper', 'Keep turnover snappy while shedding leg fatigue', [
      easyDay(0, 3),
      cruiseIntervalDay(2, 3, 800, 90),
      easyDay(4, 2.5),
      longRunDay(6, 4),
    ]),
    makeWeek('Race Week', 'Fresh legs for 5K Race Day', [
      easyDay(0, 2.5),
      recoveryDay(2, 2.5),
      easyDay(4, 2, 'Short loose shakeout.'),
      raceDaySpec(6, '5k', '5K', 3.1, 'interval'),
    ]),
  ]),
};

// ---------- 2. 5K Performance (8 weeks) ----------
const plan5kPerf: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-5k-perf',
  name: '5K Time-Goal Performance',
  distance: '5k',
  level: 'performance',
  weeksCount: 8,
  daysPerWeek: 5,
  peakWeeklyMiles: 30,
  summary:
    'Balanced VO2max track work, lactate threshold cruise intervals, and steady aerobic volume to chase a 5K PR.',
  tags: ['PR Focus', '5 Days/Wk', 'Track + Tempo'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Aerobic volume + threshold touch', [
      easyDay(0, 4),
      cruiseIntervalDay(1, 4, 1000, 75),
      easyDay(3, 4),
      recoveryDay(4, 3),
      longRunDay(6, 7),
    ]),
    makeWeek('Build', 'Add fast 400m neuromuscular economy', [
      easyDay(0, 4.5),
      trackIntervalDay(1, 8, 400, 'repetition', 90),
      easyDay(3, 4),
      tempoRunDay(4, 3),
      longRunDay(6, 7.5),
    ]),
    makeWeek('Build', 'Classic 1000m VO2max repeats + steady long run', [
      easyDay(0, 4.5),
      trackIntervalDay(1, 5, 1000, 'interval', 120),
      easyDay(3, 4.5),
      recoveryDay(4, 4),
      longRunDay(6, 8),
    ]),
    makeWeek('Cutback', 'Absorb fitness with reduced intensity', [
      easyDay(0, 4),
      tempoRunDay(1, 2.5),
      easyDay(3, 3.5),
      recoveryDay(4, 3),
      longRunDay(6, 6),
    ]),
    makeWeek('Build', 'Peak threshold stamina & 800m speed', [
      easyDay(0, 5),
      trackIntervalDay(1, 6, 800, 'interval', 120),
      easyDay(3, 4.5),
      tempoRunDay(4, 3.5),
      longRunDay(6, 8.5),
    ]),
    makeWeek('Peak', 'Highest mileage week + race-pace 1000s', [
      easyDay(0, 5),
      trackIntervalDay(1, 5, 1000, 'interval', 105),
      easyDay(3, 5),
      recoveryDay(4, 4.5),
      longRunDay(6, 9, 2, 'threshold'),
    ]),
    makeWeek('Taper', 'Sharpen race pace, cut total mileage ~25%', [
      easyDay(0, 4),
      trackIntervalDay(1, 4, 800, 'interval', 120),
      easyDay(3, 3.5),
      recoveryDay(4, 3),
      longRunDay(6, 6),
    ]),
    makeWeek('Race Week', 'Primer week leading into 5K Race Day', [
      easyDay(0, 3.5),
      trackIntervalDay(2, 4, 400, 'repetition', 90),
      easyDay(4, 2.5),
      raceDaySpec(6, '5k', '5K', 3.1, 'interval'),
    ]),
  ]),
};

// ---------- 3. 10K Finisher / Base (10 weeks) ----------
const plan10kBase: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-10k-base',
  name: '10K Finisher & Endurance Base',
  distance: '10k',
  level: 'base',
  weeksCount: 10,
  daysPerWeek: 4,
  peakWeeklyMiles: 22,
  summary:
    'Steady 10-week progression combining threshold tempo stamina and safe long runs alongside 3–4 strength days.',
  tags: ['10K Build', '4 Days/Wk', 'Hybrid Friendly'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Aerobic foundation week 1', [
      easyDay(0, 3),
      easyDay(2, 3),
      recoveryDay(4, 3),
      longRunDay(6, 5),
    ]),
    makeWeek('Base', 'Add short threshold intervals', [
      easyDay(0, 3),
      cruiseIntervalDay(2, 3, 1000, 90),
      easyDay(4, 3),
      longRunDay(6, 5.5),
    ]),
    makeWeek('Build', 'Tempo progression + longer weekend effort', [
      easyDay(0, 3.5),
      tempoRunDay(2, 2.5, 1, 1),
      recoveryDay(4, 3),
      longRunDay(6, 6),
    ]),
    makeWeek('Cutback', 'Mid-cycle recovery week', [
      easyDay(0, 3),
      recoveryDay(2, 3),
      easyDay(4, 2.5),
      longRunDay(6, 4.5),
    ]),
    makeWeek('Build', 'Introduce 800m VO2max repeats', [
      easyDay(0, 3.5),
      trackIntervalDay(2, 4, 800, 'interval', 120),
      easyDay(4, 3.5),
      longRunDay(6, 6.5),
    ]),
    makeWeek('Build', 'Longer sustained tempo focus', [
      easyDay(0, 4),
      tempoRunDay(2, 3, 1.5, 1),
      recoveryDay(4, 3),
      longRunDay(6, 7),
    ]),
    makeWeek('Cutback', 'Absorb peak aerobic load', [
      easyDay(0, 3),
      cruiseIntervalDay(2, 3, 1000, 90),
      easyDay(4, 3),
      longRunDay(6, 5),
    ]),
    makeWeek('Peak', 'Peak volume week with progression long run', [
      easyDay(0, 4),
      tempoRunDay(2, 3.5, 1.5, 1),
      recoveryDay(4, 3.5),
      longRunDay(6, 7.5, 2, 'marathon'),
    ]),
    makeWeek('Taper', 'Reduce volume while staying crisp', [
      easyDay(0, 3.5),
      cruiseIntervalDay(2, 4, 800, 90),
      easyDay(4, 3),
      longRunDay(6, 5.5),
    ]),
    makeWeek('Race Week', 'Race week taper into 10K finish', [
      easyDay(0, 3),
      recoveryDay(2, 2.5),
      easyDay(4, 2),
      raceDaySpec(6, '10k', '10K', 6.2, 'threshold'),
    ]),
  ]),
};

// ---------- 4. 10K Performance (10 weeks) ----------
const plan10kPerf: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-10k-perf',
  name: '10K Time-Goal Performance',
  distance: '10k',
  level: 'performance',
  weeksCount: 10,
  daysPerWeek: 5,
  peakWeeklyMiles: 36,
  summary:
    'High-leverage threshold + VO2max 10K block built around two weekly quality sessions and structured progression long runs.',
  tags: ['PR Focus', '5 Days/Wk', 'Threshold + VO2'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Aerobic volume + cruise baseline', [
      easyDay(0, 4.5),
      cruiseIntervalDay(1, 5, 1000, 75),
      easyDay(3, 4.5),
      recoveryDay(4, 4),
      longRunDay(6, 8),
    ]),
    makeWeek('Build', 'Threshold tempo + 400m economy', [
      easyDay(0, 5),
      trackIntervalDay(1, 8, 400, 'repetition', 90),
      easyDay(3, 4.5),
      tempoRunDay(4, 3.5),
      longRunDay(6, 9),
    ]),
    makeWeek('Build', '1000m repeats + progression long run', [
      easyDay(0, 5),
      trackIntervalDay(1, 5, 1000, 'interval', 120),
      easyDay(3, 5),
      recoveryDay(4, 4.5),
      longRunDay(6, 9.5, 2, 'marathon'),
    ]),
    makeWeek('Cutback', 'Recovery cutback week', [
      easyDay(0, 4),
      tempoRunDay(1, 3),
      easyDay(3, 4),
      recoveryDay(4, 3.5),
      longRunDay(6, 7),
    ]),
    makeWeek('Build', 'Extend tempo + 1200m track intervals', [
      easyDay(0, 5),
      trackIntervalDay(1, 4, 1200, 'interval', 120),
      easyDay(3, 5),
      tempoRunDay(4, 4),
      longRunDay(6, 10),
    ]),
    makeWeek('Build', 'High-volume cruise intervals + steady finish', [
      easyDay(0, 5.5),
      cruiseIntervalDay(1, 6, 1000, 75),
      easyDay(3, 5),
      recoveryDay(4, 4.5),
      longRunDay(6, 10.5, 3, 'threshold'),
    ]),
    makeWeek('Cutback', 'Freshen legs before peak 10K sharpening', [
      easyDay(0, 4.5),
      trackIntervalDay(1, 6, 400, 'repetition', 90),
      easyDay(3, 4),
      recoveryDay(4, 4),
      longRunDay(6, 7.5),
    ]),
    makeWeek('Peak', 'Peak mileage & 6 × 1000m race-specific intervals', [
      easyDay(0, 5.5),
      trackIntervalDay(1, 6, 1000, 'interval', 105),
      easyDay(3, 5.5),
      tempoRunDay(4, 4.5),
      longRunDay(6, 11, 3, 'marathon'),
    ]),
    makeWeek('Taper', 'Drop volume ~25%, keep neuromuscular pop', [
      easyDay(0, 4.5),
      cruiseIntervalDay(1, 4, 1000, 75),
      easyDay(3, 4),
      recoveryDay(4, 3.5),
      longRunDay(6, 7.5),
    ]),
    makeWeek('Race Week', 'Sharpen & toe the line fresh', [
      easyDay(0, 4),
      trackIntervalDay(2, 4, 400, 'interval', 90),
      easyDay(4, 2.5),
      raceDaySpec(6, '10k', '10K', 6.2, 'threshold'),
    ]),
  ]),
};

// ---------- 5. Half Marathon Base / Finisher (12 weeks) ----------
const planHalfBase: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-half-base',
  name: 'Half Marathon Finisher & Base',
  distance: 'half',
  level: 'base',
  weeksCount: 12,
  daysPerWeek: 4,
  peakWeeklyMiles: 28,
  summary:
    'Proven 12-week hybrid-athlete Half Marathon plan building safely to a 12-mile long run while leaving room for heavy gym sessions.',
  tags: ['Half Marathon', '4 Days/Wk', 'Hybrid Built'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Aerobic durability baseline', [
      easyDay(0, 3.5),
      easyDay(2, 4),
      recoveryDay(4, 3),
      longRunDay(6, 6),
    ]),
    makeWeek('Base', 'Build weekly consistency', [
      easyDay(0, 4),
      cruiseIntervalDay(2, 3, 1000, 90),
      easyDay(4, 3.5),
      longRunDay(6, 7),
    ]),
    makeWeek('Build', 'Add steady threshold tempo', [
      easyDay(0, 4),
      tempoRunDay(2, 2.5, 1.5, 1),
      recoveryDay(4, 3.5),
      longRunDay(6, 8),
    ]),
    makeWeek('Cutback', 'Recovery week', [
      easyDay(0, 3.5),
      recoveryDay(2, 3.5),
      easyDay(4, 3),
      longRunDay(6, 6),
    ]),
    makeWeek('Build', 'Marathon-pace touch + aerobic build', [
      easyDay(0, 4),
      marathonPaceDay(2, 3.5),
      easyDay(4, 4),
      longRunDay(6, 9),
    ]),
    makeWeek('Build', 'Threshold cruise strength', [
      easyDay(0, 4.5),
      cruiseIntervalDay(2, 4, 1000, 75),
      recoveryDay(4, 4),
      longRunDay(6, 10),
    ]),
    makeWeek('Build', 'Double-digit long run progression', [
      easyDay(0, 4.5),
      tempoRunDay(2, 3.5),
      easyDay(4, 4),
      longRunDay(6, 10.5, 2, 'marathon'),
    ]),
    makeWeek('Cutback', 'Consolidation recovery week', [
      easyDay(0, 4),
      recoveryDay(2, 3.5),
      easyDay(4, 3.5),
      longRunDay(6, 7.5),
    ]),
    makeWeek('Peak', 'Sustained rhythm & 11-mile long run', [
      easyDay(0, 5),
      marathonPaceDay(2, 5),
      easyDay(4, 4),
      longRunDay(6, 11, 2.5, 'marathon'),
    ]),
    makeWeek('Peak', 'Peak Half Marathon weekend (12 mi)', [
      easyDay(0, 5),
      tempoRunDay(2, 4),
      recoveryDay(4, 4),
      longRunDay(6, 12, 3, 'marathon'),
    ]),
    makeWeek('Taper', 'Begin race taper — keep legs springy', [
      easyDay(0, 4),
      cruiseIntervalDay(2, 3, 1000, 90),
      easyDay(4, 3.5),
      longRunDay(6, 8),
    ]),
    makeWeek('Race Week', 'Race-week shakeouts into 13.1', [
      easyDay(0, 3.5),
      recoveryDay(2, 3),
      easyDay(4, 2),
      raceDaySpec(6, 'half', 'Half Marathon', 13.1, 'marathon'),
    ]),
  ]),
};

// ---------- 6. Half Marathon Performance (12 weeks) ----------
const planHalfPerf: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-half-perf',
  name: 'Half Marathon Performance',
  distance: 'half',
  level: 'performance',
  weeksCount: 12,
  daysPerWeek: 5,
  peakWeeklyMiles: 44,
  summary:
    'Aggressive lactate threshold & marathon-pace progression with 14-mile peak long runs for experienced runners targeting a fast Half.',
  tags: ['Time Goal', '5 Days/Wk', 'Threshold + MP'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Aerobic volume + cruise intervals', [
      easyDay(0, 5),
      cruiseIntervalDay(1, 5, 1000, 75),
      easyDay(3, 5),
      recoveryDay(4, 4),
      longRunDay(6, 9),
    ]),
    makeWeek('Build', 'Threshold tempo + stride economy', [
      easyDay(0, 5.5),
      tempoRunDay(1, 4),
      easyDay(3, 5),
      recoveryDay(4, 4.5),
      longRunDay(6, 10),
    ]),
    makeWeek('Build', 'VO2max 1000s + progression long run', [
      easyDay(0, 5.5),
      trackIntervalDay(1, 5, 1000, 'interval', 120),
      easyDay(3, 5.5),
      marathonPaceDay(4, 5),
      longRunDay(6, 11, 2, 'marathon'),
    ]),
    makeWeek('Cutback', 'Recovery cutback week', [
      easyDay(0, 5),
      tempoRunDay(1, 3),
      easyDay(3, 4.5),
      recoveryDay(4, 4),
      longRunDay(6, 8),
    ]),
    makeWeek('Build', 'Build aerobic volume + long cruise block', [
      easyDay(0, 6),
      cruiseIntervalDay(1, 6, 1000, 60),
      easyDay(3, 6),
      recoveryDay(4, 4.5),
      longRunDay(6, 12, 3, 'marathon'),
    ]),
    makeWeek('Build', 'Half-specific sustained tempo + 13 mi', [
      easyDay(0, 6),
      trackIntervalDay(1, 6, 800, 'interval', 105),
      easyDay(3, 6),
      tempoRunDay(4, 5),
      longRunDay(6, 13, 3, 'threshold'),
    ]),
    makeWeek('Cutback', 'Absorption week before peak Half phase', [
      easyDay(0, 5),
      marathonPaceDay(1, 4),
      easyDay(3, 5),
      recoveryDay(4, 4),
      longRunDay(6, 9),
    ]),
    makeWeek('Peak', 'High-mileage threshold + 13.5 mi progression', [
      easyDay(0, 6.5),
      tempoRunDay(1, 6),
      easyDay(3, 6),
      recoveryDay(4, 5),
      longRunDay(6, 13.5, 4, 'marathon'),
    ]),
    makeWeek('Peak', 'Peak mileage week (44 mi) & 14 mi long run', [
      easyDay(0, 6.5),
      cruiseIntervalDay(1, 7, 1000, 60),
      easyDay(3, 6.5),
      marathonPaceDay(4, 6),
      longRunDay(6, 14, 4, 'threshold'),
    ]),
    makeWeek('Build', 'Controlled step-down from peak', [
      easyDay(0, 6),
      trackIntervalDay(1, 5, 1000, 'interval', 120),
      easyDay(3, 5.5),
      recoveryDay(4, 4.5),
      longRunDay(6, 11, 3, 'marathon'),
    ]),
    makeWeek('Taper', 'Taper volume while locking Half pace rhythm', [
      easyDay(0, 5),
      tempoRunDay(1, 3.5),
      easyDay(3, 4.5),
      recoveryDay(4, 3.5),
      longRunDay(6, 8),
    ]),
    makeWeek('Race Week', 'Sharp & rested for Half Marathon PR attempt', [
      easyDay(0, 4),
      cruiseIntervalDay(2, 3, 1000, 75),
      easyDay(4, 3),
      raceDaySpec(6, 'half', 'Half Marathon', 13.1, 'threshold'),
    ]),
  ]),
};

// ---------- 7. Marathon Base / Finisher (16 weeks) ----------
const planMarathonBase: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-marathon-base',
  name: 'Marathon Finisher & Hybrid Base',
  distance: 'marathon',
  level: 'base',
  weeksCount: 16,
  daysPerWeek: 4,
  peakWeeklyMiles: 40,
  summary:
    '16-week 4-day/week Marathon program designed specifically for strength athletes who want full 20-mile durability without overtraining.',
  tags: ['26.2 Finisher', '4 Days/Wk', '20-Mi Peak'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Aerobic durability week 1', [easyDay(0, 4), easyDay(2, 4.5), recoveryDay(4, 3.5), longRunDay(6, 8)]),
    makeWeek('Base', 'Settle into 4-run rhythm', [easyDay(0, 4), easyDay(2, 5), recoveryDay(4, 4), longRunDay(6, 9)]),
    makeWeek('Base', 'First marathon-pace rhythm touch', [easyDay(0, 4.5), marathonPaceDay(2, 4), easyDay(4, 4), longRunDay(6, 10)]),
    makeWeek('Cutback', 'Recovery cutback week', [easyDay(0, 4), recoveryDay(2, 4), easyDay(4, 3.5), longRunDay(6, 7.5)]),
    makeWeek('Build', 'Threshold cruise intro + 12 mi', [easyDay(0, 5), cruiseIntervalDay(2, 4, 1000, 75), easyDay(4, 4.5), longRunDay(6, 12)]),
    makeWeek('Build', 'Tempo + 13 mi steady', [easyDay(0, 5), tempoRunDay(2, 3.5), recoveryDay(4, 4.5), longRunDay(6, 13)]),
    makeWeek('Build', 'Mid-block 14 mi endurance builder', [easyDay(0, 5.5), marathonPaceDay(2, 5), easyDay(4, 5), longRunDay(6, 14)]),
    makeWeek('Cutback', 'Mid-block recovery', [easyDay(0, 4.5), recoveryDay(2, 4), easyDay(4, 4), longRunDay(6, 10)]),
    makeWeek('Build', 'Sustained 16-miler', [easyDay(0, 5.5), tempoRunDay(2, 4), recoveryDay(4, 5), longRunDay(6, 16, 3, 'marathon')]),
    makeWeek('Build', 'Threshold cruise + 17 mi', [easyDay(0, 6), cruiseIntervalDay(2, 5, 1000, 75), easyDay(4, 5), longRunDay(6, 17)]),
    makeWeek('Build', 'Long marathon-pace rehearsal + 18 mi', [easyDay(0, 6), marathonPaceDay(2, 6), recoveryDay(4, 5), longRunDay(6, 18, 4, 'marathon')]),
    makeWeek('Cutback', 'De-load before final 20-mile peak', [easyDay(0, 5), tempoRunDay(2, 3.5), easyDay(4, 4.5), longRunDay(6, 12)]),
    makeWeek('Peak', 'Peak 20-mile dress rehearsal (40 mpw)', [easyDay(0, 6.5), marathonPaceDay(2, 6), recoveryDay(4, 5), longRunDay(6, 20, 4, 'marathon')]),
    makeWeek('Taper', 'Taper Week 1 — preserve leg freshness', [easyDay(0, 5.5), tempoRunDay(2, 4), easyDay(4, 4.5), longRunDay(6, 14)]),
    makeWeek('Taper', 'Taper Week 2 — lock in fueling & pace', [easyDay(0, 4.5), marathonPaceDay(2, 3.5), recoveryDay(4, 3.5), longRunDay(6, 9)]),
    makeWeek('Race Week', 'Final Marathon taper into 26.2', [easyDay(0, 4), recoveryDay(2, 3), easyDay(4, 2.5), raceDaySpec(6, 'marathon', 'Marathon', 26.2, 'marathon')]),
  ]),
};

// ---------- 8. Marathon Performance (16 weeks) ----------
const planMarathonPerf: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'foundry-marathon-perf',
  name: 'Marathon Time-Goal Performance',
  distance: 'marathon',
  level: 'performance',
  weeksCount: 16,
  daysPerWeek: 5,
  peakWeeklyMiles: 56,
  summary:
    'Structured 16-week time-goal Marathon build blending threshold cruise sessions, big marathon-pace finishers, and two 20-mile peak weekends.',
  tags: ['BQ / PR Focus', '5 Days/Wk', '20-Mi Doubles'],
  provider: FOUNDRY_PLAN_PROVIDER,
  weeks: buildWeeks([
    makeWeek('Base', 'Aerobic volume + strides', [easyDay(0, 5.5), cruiseIntervalDay(1, 5, 1000, 75), easyDay(3, 5.5), recoveryDay(4, 4.5), longRunDay(6, 11)]),
    makeWeek('Base', 'Threshold touch + 12 mi', [easyDay(0, 6), tempoRunDay(1, 4), easyDay(3, 6), recoveryDay(4, 5), longRunDay(6, 12)]),
    makeWeek('Build', 'Progression long run (14 mi)', [easyDay(0, 6.5), trackIntervalDay(1, 5, 1000, 'interval', 120), easyDay(3, 6), marathonPaceDay(4, 5), longRunDay(6, 14, 3, 'marathon')]),
    makeWeek('Cutback', 'Consolidation recovery week', [easyDay(0, 5), recoveryDay(1, 4.5), easyDay(3, 5), easyDay(4, 4), longRunDay(6, 10)]),
    makeWeek('Build', '15 mi aerobic endurance + cruise work', [easyDay(0, 6.5), cruiseIntervalDay(1, 6, 1000, 60), easyDay(3, 6.5), recoveryDay(4, 5.5), longRunDay(6, 15)]),
    makeWeek('Build', 'Long threshold + 16 mi', [easyDay(0, 7), tempoRunDay(1, 5.5), easyDay(3, 6.5), easyDay(4, 5.5), longRunDay(6, 16, 4, 'marathon')]),
    makeWeek('Build', 'Mid-block 18 mi test', [easyDay(0, 7), trackIntervalDay(1, 6, 1000, 'interval', 105), easyDay(3, 7), marathonPaceDay(4, 6), longRunDay(6, 18, 4, 'marathon')]),
    makeWeek('Cutback', 'Absorption week', [easyDay(0, 5.5), tempoRunDay(1, 3.5), easyDay(3, 5), recoveryDay(4, 4.5), longRunDay(6, 12)]),
    makeWeek('Build', 'High-volume sustained threshold + 18 mi', [easyDay(0, 7.5), tempoRunDay(1, 6.5), easyDay(3, 7), recoveryDay(4, 6), longRunDay(6, 18, 5, 'marathon')]),
    makeWeek('Peak', 'First 20-miler + cruise intervals', [easyDay(0, 8), cruiseIntervalDay(1, 7, 1000, 60), easyDay(3, 7.5), easyDay(4, 6), longRunDay(6, 20, 5, 'marathon')]),
    makeWeek('Peak', 'Peak mileage week (56 mpw) + big MP tempo', [easyDay(0, 8), tempoRunDay(1, 7), easyDay(3, 8), marathonPaceDay(4, 8), longRunDay(6, 18)]),
    makeWeek('Cutback', 'Step-back before second 20-miler', [easyDay(0, 6.5), recoveryDay(1, 5), easyDay(3, 6), easyDay(4, 5), longRunDay(6, 14)]),
    makeWeek('Peak', 'Final 20-mile marathon simulation', [easyDay(0, 7.5), tempoRunDay(1, 5.5), easyDay(3, 7), recoveryDay(4, 5.5), longRunDay(6, 20, 6, 'marathon')]),
    makeWeek('Taper', 'Taper Week 1 — sharpen at marathon/threshold pace', [easyDay(0, 6.5), cruiseIntervalDay(1, 5, 1000, 75), easyDay(3, 6), recoveryDay(4, 4.5), longRunDay(6, 14)]),
    makeWeek('Taper', 'Taper Week 2 — glycogen & leg recovery', [easyDay(0, 5.5), marathonPaceDay(1, 4), easyDay(3, 4.5), recoveryDay(4, 4), longRunDay(6, 9)]),
    makeWeek('Race Week', 'Marathon Race Week', [easyDay(0, 4.5), recoveryDay(2, 3.5), easyDay(4, 2.5), raceDaySpec(6, 'marathon', 'Marathon', 26.2, 'marathon')]),
  ]),
};

export const BUILT_IN_RUN_PLANS: FoundryRunPlanV1[] = [
  plan5kBase,
  plan5kPerf,
  plan10kBase,
  plan10kPerf,
  planHalfBase,
  planHalfPerf,
  planMarathonBase,
  planMarathonPerf,
];

const SAMPLE_PARTNER_PLAN_OBJECT: FoundryRunPlanV1 = {
  schemaVersion: 'foundry-plan/v1',
  id: 'partner-coach-5k-kickstart',
  name: 'Partner Coach 4-Week 5K Kickstart',
  distance: '5k',
  level: 'base',
  weeksCount: 4,
  daysPerWeek: 3,
  peakWeeklyMiles: 12,
  summary:
    'Compact 4-week sample plan demonstrating the open foundry-plan/v1 partner JSON format.',
  tags: ['Partner Sample', '3 Days/Wk'],
  provider: {
    id: 'sample-partner-club',
    name: 'Midwest Distance Collective',
    tagline: 'Community road & track plans',
    badgeLabel: 'Partner Coach',
    websiteUrl: 'https://foundrylift.com/',
    license: 'Free for Foundry athletes',
  },
  weeks: buildWeeks([
    makeWeek('Base', 'Easy aerobic build', [easyDay(1, 2.5), easyDay(3, 2.5), longRunDay(6, 4)]),
    makeWeek('Build', 'Add short threshold intervals', [easyDay(1, 3), cruiseIntervalDay(3, 3, 800, 90), longRunDay(6, 4.5)]),
    makeWeek('Peak', 'Peak week tempo', [easyDay(1, 3), tempoRunDay(3, 2.5), longRunDay(6, 5)]),
    makeWeek('Race Week', 'Fresh legs for Race Day', [easyDay(1, 2.5), recoveryDay(3, 2), raceDaySpec(6, '5k', '5K', 3.1, 'interval')]),
  ]),
};

export const SAMPLE_PARTNER_PLAN_JSON = JSON.stringify(
  SAMPLE_PARTNER_PLAN_OBJECT,
  null,
  2
);

export const PLAN_PRIORITY_ORDER: Record<RunPriority, number> = {
  race: 0,
  long_run: 1,
  key: 2,
  easy: 3,
};

export const PLAN_CATEGORY_LABELS: Record<RunCategory, string> = {
  easy: 'Easy',
  recovery: 'Recovery',
  workout: 'Workout',
  tempo: 'Tempo',
  long_run: 'Long Run',
  race: 'Race',
};
