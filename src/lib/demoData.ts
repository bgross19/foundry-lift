import { COMMERCIAL_GYM_EQUIPMENT, DEFAULT_SETTINGS, MOBILITY_DAY_KEY } from '../data/splits';
import { addDaysToDateString, parseLocalDateNoon, toLocalDateString } from '../engine/hybridPlan';
import type {
  AthleteRosterSummary,
  CoachAthleteLink,
  CoachProfile,
  PlanTemplate,
  TrainingGroup,
} from '../types/coach';
import type { PlannedWorkout } from '../types/running';
import type {
  EffortRating,
  ExercisePreference,
  StravaRunSummary,
  UserSettings,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../types/workout';

export interface DemoCoachData {
  coachUserId: string;
  profile: CoachProfile;
  links: CoachAthleteLink[];
  groups: TrainingGroup[];
  templates: PlanTemplate[];
  rosterData: Record<string, AthleteRosterSummary>;
}

export interface InvestorDemoDataset {
  settings: UserSettings;
  workouts: Workout[];
  preferences: Record<string, ExercisePreference>;
  stravaRuns: StravaRunSummary[];
  plannedWorkouts: PlannedWorkout[];
  coachData: DemoCoachData;
}

function isoAtLocalHour(dateStr: string, hour: number): string {
  const dt = parseLocalDateNoon(dateStr);
  dt.setHours(hour, 15, 0, 0);
  return dt.toISOString();
}

function buildStrengthExercise(
  id: string,
  orderIndex: number,
  exerciseId: string,
  weight: number,
  repsPerSet: number[],
  effortRating: EffortRating,
  completedAt: string,
  options: {
    includeWarmup?: boolean;
    markTopSetPR?: boolean;
    supersetGroup?: string | null;
    targetRepMin?: number;
    targetRepMax?: number;
    restSec?: number;
  } = {}
): WorkoutExercise {
  const {
    includeWarmup = false,
    markTopSetPR = false,
    supersetGroup = null,
    targetRepMin = 6,
    targetRepMax = 10,
    restSec = 120,
  } = options;

  const sets: WorkoutSet[] = [];
  if (includeWarmup && weight > 45) {
    sets.push({
      id: `${id}-w0`,
      setIndex: 0,
      isWarmup: true,
      weight: Math.max(45, Math.round((weight * 0.6) / 5) * 5),
      reps: 5,
      completed: true,
      isPr: false,
      completedAt,
      updatedAt: completedAt,
    });
  }

  const offset = sets.length;
  repsPerSet.forEach((reps, i) => {
    sets.push({
      id: `${id}-s${i}`,
      setIndex: offset + i,
      isWarmup: false,
      weight,
      reps,
      completed: true,
      isPr: markTopSetPR && i === 0,
      completedAt,
      updatedAt: completedAt,
    });
  });

  return {
    id,
    exerciseId,
    orderIndex,
    supersetGroup,
    targetRepMin,
    targetRepMax,
    restSec,
    effortRating,
    sets,
    updatedAt: completedAt,
  };
}

function makeStravaRun(
  id: number,
  name: string,
  startDate: string,
  distanceMeters: number,
  movingTimeSec: number,
  averageHeartrate: number,
  elevationGainMeters = 45,
  workoutType: number | null = null
): StravaRunSummary {
  return {
    id,
    name,
    sportType: 'Run',
    startDate,
    distanceMeters,
    movingTimeSec,
    elapsedTimeSec: movingTimeSec + 90,
    elevationGainMeters,
    sufferScore: Math.round(movingTimeSec / 65),
    averageHeartrate,
    workoutType,
  };
}

export function buildInvestorDemoDataset(nowMs: number = Date.now()): InvestorDemoDataset {
  const todayDate = toLocalDateString(new Date(nowMs));
  const nowIso = new Date(nowMs).toISOString();

  const settings: UserSettings = {
    ...DEFAULT_SETTINGS,
    activeSplit: 'ppl',
    activeGymProfile: 'commercial',
    equipment: { ...COMMERCIAL_GYM_EQUIPMENT },
    runnerFeaturesEnabled: true,
    coachModeEnabled: true,
    weeklySessionGoal: 4,
    defaultConsistencyWeeks: 8,
    units: 'lbs',
    theme: 'light',
    updatedAt: nowIso,
  };

  const workouts: Workout[] = [];

  // Build 7 prior weeks of Pull -> Legs -> Push rotations + latest Pull 2 days ago
  // so Today's Lineup starts on Legs and tomorrow's planned Long Run triggers Pre-Long-Run tip.
  const weeks = 7;
  for (let w = weeks; w >= 1; w--) {
    const baseOffset = -(w * 7);
    const prog = (weeks - w) * 5;

    // Legs
    const legsDate = addDaysToDateString(todayDate, baseOffset);
    const legsAt = isoAtLocalHour(legsDate, 7);
    const isPeakLegs = w === 1;
    const squatWeight = 205 + prog;
    const rdlWeight = 185 + prog;
    const legsEx: WorkoutExercise[] = [
      buildStrengthExercise(`demo-l-${w}-1`, 0, 'bb_back_squat', squatWeight, [6, 6, 5], 'target', legsAt, {
        includeWarmup: true,
        markTopSetPR: isPeakLegs,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
      }),
      buildStrengthExercise(`demo-l-${w}-2`, 1, 'bb_rdl', rdlWeight, [8, 8, 7], 'target', legsAt, {
        includeWarmup: true,
        targetRepMin: 6,
        targetRepMax: 10,
        restSec: 150,
      }),
      buildStrengthExercise(`demo-l-${w}-3`, 2, 'db_bulgarian_split_squat', 35 + Math.floor(prog / 10) * 5, [8, 8, 8], 'hard', legsAt, {
        targetRepMin: 8,
        targetRepMax: 10,
        restSec: 120,
      }),
      buildStrengthExercise(`demo-l-${w}-4`, 3, 'seated_leg_curl', 110 + Math.floor(prog / 5) * 5, [12, 11, 10], 'easy', legsAt, {
        supersetGroup: `ss-l-${w}`,
        targetRepMin: 10,
        targetRepMax: 15,
        restSec: 75,
      }),
      buildStrengthExercise(`demo-l-${w}-5`, 4, 'seated_calf_machine', 90 + Math.floor(prog / 10) * 5, [15, 14, 14], 'easy', legsAt, {
        supersetGroup: `ss-l-${w}`,
        targetRepMin: 12,
        targetRepMax: 16,
        restSec: 75,
      }),
      buildStrengthExercise(`demo-l-${w}-6`, 5, 'weighted_plank', 0, [45, 45, 45], 'target', legsAt, {
        targetRepMin: 40,
        targetRepMax: 60,
        restSec: 60,
      }),
    ];
    workouts.push({
      id: `demo-w-legs-${w}`,
      splitId: 'ppl',
      dayKey: 'legs',
      title: 'Legs',
      gymProfile: 'commercial',
      startedAt: legsAt,
      completedAt: legsAt,
      durationSec: 3420,
      totalVolume: squatWeight * 17 + rdlWeight * 23 + 3150,
      notes: '',
      cooldownCompleted: true,
      exercises: legsEx,
      updatedAt: legsAt,
    });

    // Push
    const pushDate = addDaysToDateString(todayDate, baseOffset + 2);
    const pushAt = isoAtLocalHour(pushDate, 17);
    const isPeakPush = w === 1;
    const benchWeight = 160 + Math.floor(prog / 5) * 5;
    const ohpWeight = 100 + Math.floor(prog / 10) * 5;
    const pushEx: WorkoutExercise[] = [
      buildStrengthExercise(`demo-p-${w}-1`, 0, 'bb_bench_press', benchWeight, [6, 6, 6], 'target', pushAt, {
        includeWarmup: true,
        markTopSetPR: isPeakPush,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
      }),
      buildStrengthExercise(`demo-p-${w}-2`, 1, 'bb_ohp', ohpWeight, [6, 6, 5], 'hard', pushAt, {
        includeWarmup: true,
        targetRepMin: 5,
        targetRepMax: 8,
        restSec: 150,
      }),
      buildStrengthExercise(`demo-p-${w}-3`, 2, 'db_incline_press', 55 + Math.floor(prog / 10) * 5, [9, 9, 8], 'target', pushAt, {
        targetRepMin: 8,
        targetRepMax: 12,
        restSec: 90,
      }),
      buildStrengthExercise(`demo-p-${w}-4`, 3, 'cable_lateral_raise', 20, [14, 14, 12], 'easy', pushAt, {
        supersetGroup: `ss-p-${w}`,
        targetRepMin: 12,
        targetRepMax: 16,
        restSec: 60,
      }),
      buildStrengthExercise(`demo-p-${w}-5`, 4, 'cable_tricep_pushdown', 60 + Math.floor(prog / 10) * 5, [12, 12, 10], 'easy', pushAt, {
        supersetGroup: `ss-p-${w}`,
        targetRepMin: 10,
        targetRepMax: 14,
        restSec: 60,
      }),
    ];
    workouts.push({
      id: `demo-w-push-${w}`,
      splitId: 'ppl',
      dayKey: 'push',
      title: 'Push',
      gymProfile: 'commercial',
      startedAt: pushAt,
      completedAt: pushAt,
      durationSec: 3180,
      totalVolume: benchWeight * 18 + ohpWeight * 17 + 2900,
      notes: '',
      cooldownCompleted: true,
      exercises: pushEx,
      updatedAt: pushAt,
    });

    // Pull
    const pullDate = addDaysToDateString(todayDate, baseOffset + 4);
    const pullAt = isoAtLocalHour(pullDate, 7);
    const isPeakPull = w === 1;
    const rowWeight = 145 + prog;
    const pullEx: WorkoutExercise[] = [
      buildStrengthExercise(`demo-u-${w}-1`, 0, 'pull_up', 25 + Math.floor(prog / 10) * 5, [7, 6, 6], 'target', pullAt, {
        markTopSetPR: isPeakPull,
        targetRepMin: 6,
        targetRepMax: 10,
        restSec: 150,
      }),
      buildStrengthExercise(`demo-u-${w}-2`, 1, 'bb_bent_row', rowWeight, [8, 8, 7], 'target', pullAt, {
        includeWarmup: true,
        targetRepMin: 6,
        targetRepMax: 10,
        restSec: 120,
      }),
      buildStrengthExercise(`demo-u-${w}-3`, 2, 'seated_cable_row', 135 + Math.floor(prog / 5) * 5, [10, 10, 9], 'easy', pullAt, {
        targetRepMin: 8,
        targetRepMax: 12,
        restSec: 90,
      }),
      buildStrengthExercise(`demo-u-${w}-4`, 3, 'cable_face_pull', 45, [15, 15, 14], 'easy', pullAt, {
        supersetGroup: `ss-u-${w}`,
        targetRepMin: 12,
        targetRepMax: 18,
        restSec: 60,
      }),
      buildStrengthExercise(`demo-u-${w}-5`, 4, 'db_hammer_curl', 35, [10, 10, 10], 'easy', pullAt, {
        supersetGroup: `ss-u-${w}`,
        targetRepMin: 10,
        targetRepMax: 12,
        restSec: 60,
      }),
    ];
    workouts.push({
      id: `demo-w-pull-${w}`,
      splitId: 'ppl',
      dayKey: 'pull',
      title: 'Pull',
      gymProfile: 'commercial',
      startedAt: pullAt,
      completedAt: pullAt,
      durationSec: 3060,
      totalVolume: rowWeight * 23 + 3100,
      notes: '',
      cooldownCompleted: false,
      exercises: pullEx,
      updatedAt: pullAt,
    });
  }

  // Most recent strength workout 2 days ago (Pull) so next strength day is Legs
  const recentPullDate = addDaysToDateString(todayDate, -2);
  const recentPullAt = isoAtLocalHour(recentPullDate, 7);
  workouts.push({
    id: 'demo-w-pull-latest',
    splitId: 'ppl',
    dayKey: 'pull',
    title: 'Pull',
    gymProfile: 'commercial',
    startedAt: recentPullAt,
    completedAt: recentPullAt,
    durationSec: 2940,
    totalVolume: 7120,
    notes: 'Snappy bar speed and clean scapular control.',
    cooldownCompleted: true,
    exercises: [
      buildStrengthExercise('demo-latest-u-1', 0, 'pull_up', 45, [7, 7, 6], 'target', recentPullAt, {
        markTopSetPR: true,
        targetRepMin: 6,
        targetRepMax: 10,
        restSec: 150,
      }),
      buildStrengthExercise('demo-latest-u-2', 1, 'bb_bent_row', 180, [8, 8, 8], 'target', recentPullAt, {
        includeWarmup: true,
        targetRepMin: 6,
        targetRepMax: 10,
        restSec: 120,
      }),
      buildStrengthExercise('demo-latest-u-3', 2, 'cable_face_pull', 50, [15, 15, 15], 'easy', recentPullAt, {
        targetRepMin: 12,
        targetRepMax: 18,
        restSec: 60,
      }),
      buildStrengthExercise('demo-latest-u-4', 3, 'db_hammer_curl', 40, [10, 10, 10], 'easy', recentPullAt, {
        targetRepMin: 10,
        targetRepMax: 12,
        restSec: 60,
      }),
    ],
    updatedAt: recentPullAt,
  });

  // Mobility sessions creating Lift+Run+Mobility (tri) and Run+Mobility (dual) heatmap cells
  const triDayDate = addDaysToDateString(todayDate, -5); // Same day as demo-w-push-1 + Strava run 990103
  const triDayAt = isoAtLocalHour(triDayDate, 20);
  workouts.push({
    id: 'demo-w-mob-tri',
    splitId: 'ppl',
    dayKey: MOBILITY_DAY_KEY,
    title: 'Evening Hip & Thoracic Flow',
    gymProfile: 'bodyweight',
    startedAt: triDayAt,
    completedAt: triDayAt,
    durationSec: 1200,
    totalVolume: 0,
    notes: 'Opened up hips between lift and threshold prep.',
    cooldownCompleted: true,
    exercises: [
      buildStrengthExercise('demo-mob-1', 0, 'mob_90_90_hip', 0, [60, 60], 'easy', triDayAt, {
        targetRepMin: 45,
        targetRepMax: 60,
        restSec: 30,
      }),
      buildStrengthExercise('demo-mob-2', 1, 'mob_worlds_greatest', 0, [45, 45], 'easy', triDayAt, {
        targetRepMin: 40,
        targetRepMax: 60,
        restSec: 30,
      }),
      buildStrengthExercise('demo-mob-3', 2, 'mob_thoracic_open_book', 0, [45, 45], 'easy', triDayAt, {
        targetRepMin: 40,
        targetRepMax: 60,
        restSec: 30,
      }),
    ],
    updatedAt: triDayAt,
  });

  const runMobDate = addDaysToDateString(todayDate, -10); // Paired with Easy Recovery run 990105
  const runMobAt = isoAtLocalHour(runMobDate, 19);
  workouts.push({
    id: 'demo-w-mob-run',
    splitId: 'ppl',
    dayKey: MOBILITY_DAY_KEY,
    title: 'Runner Calf & Hip Decompression',
    gymProfile: 'bodyweight',
    startedAt: runMobAt,
    completedAt: runMobAt,
    durationSec: 960,
    totalVolume: 0,
    notes: '',
    cooldownCompleted: true,
    exercises: [
      buildStrengthExercise('demo-mob-4', 0, 'mob_couch_stretch', 0, [60, 60], 'easy', runMobAt, {
        targetRepMin: 45,
        targetRepMax: 60,
        restSec: 30,
      }),
      buildStrengthExercise('demo-mob-5', 1, 'mob_ankle_wall_mob', 0, [45, 45], 'easy', runMobAt, {
        targetRepMin: 40,
        targetRepMax: 60,
        restSec: 30,
      }),
    ],
    updatedAt: runMobAt,
  });

  // Ensure newest-first ordering so getExerciseHistory and HistoryView display in chronological reverse order
  workouts.sort((a, b) => {
    const aMs = new Date(a.completedAt ?? a.startedAt).getTime();
    const bMs = new Date(b.completedAt ?? b.startedAt).getTime();
    return bMs - aMs;
  });

  const runYesterday = makeStravaRun(
    990101,
    'Morning Shakeout Run',
    isoAtLocalHour(addDaysToDateString(todayDate, -1), 7),
    8047,
    2490,
    141,
    38,
    0
  );
  const runThreshold = makeStravaRun(
    990102,
    'Threshold 6x1km Cruise',
    isoAtLocalHour(addDaysToDateString(todayDate, -3), 17),
    11265,
    2880,
    164,
    52,
    3
  );

  const stravaRuns: StravaRunSummary[] = [
    runYesterday,
    runThreshold,
    makeStravaRun(
      990103,
      'Double Threshold Aerobic Easy',
      isoAtLocalHour(triDayDate, 6),
      9656,
      2940,
      143,
      44,
      0
    ),
    makeStravaRun(
      990104,
      'Sunday Trail Long Run',
      isoAtLocalHour(addDaysToDateString(todayDate, -6), 8),
      20921,
      6360,
      151,
      210,
      2
    ),
    makeStravaRun(
      990105,
      'Easy Recovery Miles + Strides',
      isoAtLocalHour(runMobDate, 17),
      6437,
      2010,
      138,
      28,
      0
    ),
    makeStravaRun(
      990106,
      'Midweek Steady Aerobic',
      isoAtLocalHour(addDaysToDateString(todayDate, -12), 7),
      12875,
      3840,
      149,
      68,
      0
    ),
    makeStravaRun(
      990107,
      'Long Progression Run',
      isoAtLocalHour(addDaysToDateString(todayDate, -13), 8),
      19312,
      5820,
      152,
      175,
      2
    ),
    makeStravaRun(
      990108,
      'Tempo 4 mi @ Half Marathon Pace',
      isoAtLocalHour(addDaysToDateString(todayDate, -20), 7),
      11265,
      2910,
      163,
      54,
      3
    ),
    makeStravaRun(
      990109,
      'Easy Base Builder',
      isoAtLocalHour(addDaysToDateString(todayDate, -27), 7),
      9656,
      2980,
      142,
      40,
      0
    ),
    makeStravaRun(
      990110,
      'Weekend Rolling Hills',
      isoAtLocalHour(addDaysToDateString(todayDate, -34), 8),
      17703,
      5340,
      150,
      190,
      2
    ),
  ];

  const plannedWorkouts: PlannedWorkout[] = [
    {
      id: 'demo-plan-run-yesterday',
      scheduledDate: addDaysToDateString(todayDate, -1),
      sport: 'run',
      title: '5 mi Easy Aerobic',
      notes: 'Relaxed cadence, conversational breathing.',
      status: 'completed',
      runCategory: 'easy',
      priority: 'easy',
      estimatedDistanceMeters: 8047,
      estimatedDurationSec: 2520,
      completedStravaActivityId: runYesterday.id,
      stravaActual: runYesterday,
      updatedAt: nowIso,
    },
    {
      id: 'demo-plan-run-tempo',
      scheduledDate: addDaysToDateString(todayDate, -3),
      sport: 'run',
      title: 'Threshold 6x1km Cruise',
      notes: '6 x 1km @ threshold effort, 60s float jog.',
      status: 'completed',
      runCategory: 'workout',
      priority: 'key',
      estimatedDistanceMeters: 10944,
      estimatedDurationSec: 3000,
      completedStravaActivityId: runThreshold.id,
      stravaActual: runThreshold,
      updatedAt: nowIso,
    },
    {
      id: 'demo-plan-strength-today',
      scheduledDate: todayDate,
      sport: 'strength',
      title: 'Legs (Pre-Long-Run Modified)',
      notes: 'Lower eccentric load ahead of tomorrow long run.',
      status: 'planned',
      strengthDayKey: 'legs',
      updatedAt: nowIso,
    },
    {
      id: 'demo-plan-long-run-tomorrow',
      scheduledDate: addDaysToDateString(todayDate, 1),
      sport: 'run',
      title: '14 mi Progression Long Run',
      notes: 'First 10 mi easy, final 4 mi dial down toward marathon pace.',
      status: 'planned',
      runCategory: 'long_run',
      priority: 'long_run',
      estimatedDistanceMeters: 22530,
      estimatedDurationSec: 6840,
      steps: [
        {
          kind: 'step',
          id: 'demo-lr-1',
          intensity: 'warmup',
          durationType: 'distance',
          durationValue: 2,
          durationUnit: 'mi',
          target: { type: 'pace_zone', paceZone: 'easy' },
        },
        {
          kind: 'step',
          id: 'demo-lr-2',
          intensity: 'active',
          durationType: 'distance',
          durationValue: 8,
          durationUnit: 'mi',
          target: { type: 'pace_zone', paceZone: 'easy' },
        },
        {
          kind: 'step',
          id: 'demo-lr-3',
          intensity: 'active',
          durationType: 'distance',
          durationValue: 4,
          durationUnit: 'mi',
          target: { type: 'pace_zone', paceZone: 'marathon' },
        },
      ],
      updatedAt: nowIso,
    },
    {
      id: 'demo-plan-mobility-after',
      scheduledDate: addDaysToDateString(todayDate, 2),
      sport: 'mobility',
      title: 'Post-Long-Run Hip & Ankle Reset',
      notes: '15-minute flush flow after long run.',
      status: 'planned',
      updatedAt: nowIso,
    },
    {
      id: 'demo-plan-strides-next',
      scheduledDate: addDaysToDateString(todayDate, 3),
      sport: 'run',
      title: '6 mi Easy + 6x20s Strides',
      notes: 'Keep legs snappy without accumulating lactate.',
      status: 'planned',
      runCategory: 'easy',
      priority: 'easy',
      estimatedDistanceMeters: 9656,
      estimatedDurationSec: 3000,
      updatedAt: nowIso,
    },
  ];

  const preferences: Record<string, ExercisePreference> = {
    bb_back_squat: {
      exerciseId: 'bb_back_squat',
      pinned: true,
      excluded: false,
      personalNote: 'High-bar, controlled 2s eccentric; belt on top working sets only.',
      updatedAt: nowIso,
    },
    bb_bench_press: {
      exerciseId: 'bb_bench_press',
      pinned: true,
      excluded: false,
      personalNote: 'Light touch on sternum, squeeze shoulder blades before unrack.',
      updatedAt: nowIso,
    },
    db_bulgarian_split_squat: {
      exerciseId: 'db_bulgarian_split_squat',
      pinned: false,
      excluded: false,
      personalNote: 'Rear foot on low bench; slight forward torso lean for glute drive.',
      updatedAt: nowIso,
    },
  };

  const coachUserId = 'demo-coach-alex';
  const coachProfile: CoachProfile = {
    userId: coachUserId,
    displayName: 'Coach Alex Mercer',
    organization: 'Foundry Hybrid Endurance Club',
    bio: 'Hybrid strength & distance coach managing collegiate and marathon blocks.',
    updatedAt: nowIso,
  };

  const links: CoachAthleteLink[] = [
    {
      id: 'demo-link-1',
      coachId: coachUserId,
      athleteId: 'demo-ath-jordan',
      inviteCode: 'DEMO-JR01',
      inviteLabel: 'Jordan Reyes',
      athleteName: 'Jordan Reyes',
      athleteEmail: 'jordan@example.com',
      status: 'active',
      createdAt: nowIso,
      acceptedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-link-2',
      coachId: coachUserId,
      athleteId: 'demo-ath-maya',
      inviteCode: 'DEMO-ML02',
      inviteLabel: 'Maya Lin',
      athleteName: 'Maya Lin',
      athleteEmail: 'maya@example.com',
      status: 'active',
      createdAt: nowIso,
      acceptedAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-link-3',
      coachId: coachUserId,
      athleteId: 'demo-ath-devon',
      inviteCode: 'DEMO-DB03',
      inviteLabel: 'Devon Brooks',
      athleteName: 'Devon Brooks',
      athleteEmail: 'devon@example.com',
      status: 'active',
      createdAt: nowIso,
      acceptedAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const groups: TrainingGroup[] = [
    {
      id: 'demo-group-marathon',
      coachId: coachUserId,
      name: 'Fall Half-Marathon Squad',
      description: '2x/wk low-DOMS lower strength + 4-day polarized running build',
      color: '#ea580c',
      memberAthleteIds: ['demo-ath-jordan', 'demo-ath-maya'],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const templates: PlanTemplate[] = [
    {
      id: 'demo-template-hybrid',
      coachId: coachUserId,
      name: '2-Week Hybrid Peak Primer',
      description: 'Low-DOMS runner strength paired with threshold & long run progression.',
      weeks: 2,
      items: [
        {
          id: 'demo-ti-1',
          weekOffset: 0,
          dayOfWeek: 0,
          sport: 'strength',
          title: 'Runner Lower Stability',
          notes: 'Single-leg stability + Nordic & calf prep',
          strengthDayKey: 'runner_lower',
        },
        {
          id: 'demo-ti-2',
          weekOffset: 0,
          dayOfWeek: 1,
          sport: 'run',
          title: '6 mi Aerobic + 4x20s Strides',
          notes: 'Relaxed turnover',
          runCategory: 'easy',
          priority: 'easy',
        },
        {
          id: 'demo-ti-3',
          weekOffset: 0,
          dayOfWeek: 3,
          sport: 'run',
          title: 'Threshold 4x5 min',
          notes: '90s jog recovery',
          runCategory: 'workout',
          priority: 'key',
        },
        {
          id: 'demo-ti-4',
          weekOffset: 0,
          dayOfWeek: 5,
          sport: 'run',
          title: '12 mi Long Run',
          notes: 'Smooth finish',
          runCategory: 'long_run',
          priority: 'long_run',
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const jordanActual = makeStravaRun(
    990201,
    '8 mi Tempo',
    isoAtLocalHour(addDaysToDateString(todayDate, -2), 7),
    12910,
    3540,
    162,
    60,
    3
  );
  const mayaActual = makeStravaRun(
    990202,
    '6 mi Aerobic',
    isoAtLocalHour(addDaysToDateString(todayDate, -1), 7),
    9700,
    2890,
    145,
    42,
    0
  );

  const rosterData: Record<string, AthleteRosterSummary> = {
    'demo-ath-jordan': {
      athleteId: 'demo-ath-jordan',
      activeSplit: 'runner',
      activeGymProfile: 'school',
      units: 'lbs',
      plannedWorkouts: [
        {
          id: 'demo-jr-1',
          scheduledDate: addDaysToDateString(todayDate, -2),
          sport: 'run',
          title: '8 mi Tempo',
          notes: 'Felt strong on final mile.',
          status: 'completed',
          runCategory: 'tempo',
          priority: 'key',
          estimatedDistanceMeters: 12875,
          estimatedDurationSec: 3600,
          stravaActual: jordanActual,
          coachId: coachUserId,
          groupId: 'demo-group-marathon',
          updatedAt: nowIso,
        },
        {
          id: 'demo-jr-2',
          scheduledDate: todayDate,
          sport: 'run',
          title: '5 mi Easy Recovery',
          notes: 'Keep HR under 148 bpm.',
          status: 'planned',
          runCategory: 'easy',
          priority: 'easy',
          estimatedDistanceMeters: 8047,
          estimatedDurationSec: 2520,
          coachId: coachUserId,
          groupId: 'demo-group-marathon',
          updatedAt: nowIso,
        },
      ],
      completedLifts: [
        {
          id: 'demo-jr-lift-1',
          title: 'Runner Lower Stability',
          dayKey: 'runner_lower',
          splitId: 'runner',
          completedAt: isoAtLocalHour(addDaysToDateString(todayDate, -1), 16),
          durationSec: 2640,
          totalVolume: 6420,
        },
      ],
    },
    'demo-ath-maya': {
      athleteId: 'demo-ath-maya',
      activeSplit: 'ppl',
      activeGymProfile: 'commercial',
      units: 'lbs',
      plannedWorkouts: [
        {
          id: 'demo-ml-1',
          scheduledDate: addDaysToDateString(todayDate, -1),
          sport: 'run',
          title: '6 mi Aerobic',
          notes: '',
          status: 'completed',
          runCategory: 'easy',
          priority: 'easy',
          estimatedDistanceMeters: 9656,
          estimatedDurationSec: 2940,
          stravaActual: mayaActual,
          coachId: coachUserId,
          groupId: 'demo-group-marathon',
          updatedAt: nowIso,
        },
        {
          id: 'demo-ml-2',
          scheduledDate: addDaysToDateString(todayDate, 1),
          sport: 'run',
          title: '10 mi Progression Long Run',
          notes: '',
          status: 'planned',
          runCategory: 'long_run',
          priority: 'long_run',
          estimatedDistanceMeters: 16093,
          estimatedDurationSec: 4920,
          coachId: coachUserId,
          groupId: 'demo-group-marathon',
          updatedAt: nowIso,
        },
      ],
      completedLifts: [
        {
          id: 'demo-ml-lift-1',
          title: 'Upper Posture & Core',
          dayKey: 'runner_upper',
          splitId: 'runner',
          completedAt: isoAtLocalHour(addDaysToDateString(todayDate, -2), 7),
          durationSec: 2400,
          totalVolume: 4950,
        },
      ],
    },
    'demo-ath-devon': {
      athleteId: 'demo-ath-devon',
      activeSplit: 'ppl',
      activeGymProfile: 'bodyweight',
      units: 'lbs',
      plannedWorkouts: [
        {
          id: 'demo-db-1',
          scheduledDate: todayDate,
          sport: 'mobility',
          title: 'Travel Hip & Spine Flow',
          notes: '15 min hotel floor routine.',
          status: 'planned',
          coachId: coachUserId,
          updatedAt: nowIso,
        },
      ],
      completedLifts: [
        {
          id: 'demo-db-lift-1',
          title: 'Legs — Bodyweight Travel',
          dayKey: 'legs',
          splitId: 'ppl',
          completedAt: isoAtLocalHour(addDaysToDateString(todayDate, -3), 8),
          durationSec: 1980,
          totalVolume: 0,
        },
      ],
    },
  };

  return {
    settings,
    workouts,
    preferences,
    stravaRuns,
    plannedWorkouts,
    coachData: {
      coachUserId,
      profile: coachProfile,
      links,
      groups,
      templates,
      rosterData,
    },
  };
}
