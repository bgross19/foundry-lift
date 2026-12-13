import { estimate1RM, formatWeightDisplay, getExerciseHistory } from '../engine/progression';
import type {
  EffortRating,
  ExerciseDef,
  MovementPattern,
  Units,
  Workout,
  WorkoutSet,
} from '../types/workout';
import { formatDateShort, formatRelativeTime } from './format';

export const TIMED_EXERCISE_IDS = new Set([
  'weighted_plank',
  'trap_bar_farmers_carry',
  'suitcase_carry',
  'pt_wall_sit_iso',
]);

/**
 * Returns true for timed holds, loaded carries, and mobility stretches tracked in seconds.
 */
export function isTimedExercise(def?: ExerciseDef): boolean {
  if (!def) return false;
  if (def.movementPattern === 'mobility') return true;
  if (TIMED_EXERCISE_IDS.has(def.id)) return true;
  return /\b(plank|hold|carry|farmer|wall sit|dead hang|l-sit)\b/i.test(def.name);
}

export const MOVEMENT_PATTERN_LABELS: Record<MovementPattern, string> = {
  squat: 'Squat',
  hinge: 'Hip Hinge',
  lunge: 'Single-Leg / Lunge',
  calf: 'Calves',
  horizontal_push: 'Horizontal Push',
  vertical_push: 'Vertical Push',
  horizontal_pull: 'Horizontal Pull',
  vertical_pull: 'Vertical Pull',
  fly_raise: 'Shoulders / Fly',
  biceps: 'Biceps',
  triceps: 'Triceps',
  core: 'Core & Stability',
  neck: 'Neck',
  mobility: 'Mobility & Recovery',
  physical_therapy: 'Physical Therapy & Rehab',
};

export interface LiftHowToGuide {
  patternLabel: string;
  overview: string;
  steps: [string, string, string];
  keyCue: string | null;
  isTimed: boolean;
}

function getLoadSetupPhrase(def: ExerciseDef): string {
  switch (def.loadType) {
    case 'barbell':
      return 'Center yourself evenly on the barbell with a balanced, symmetrical grip and braced trunk.';
    case 'dumbbell':
      return def.dumbbellMode === 'single'
        ? 'Hold the single dumbbell or kettlebell securely close to your center of mass.'
        : 'Set both dumbbells evenly before initiating the rep, packing your shoulders down and back.';
    case 'machine':
      return 'Adjust the seat, pad, or cable height so the resistance line matches your natural joint path.';
    case 'band':
      return 'Anchor the resistance band securely and take up slack before beginning the first repetition.';
    case 'bodyweight_plus':
    default:
      return 'Set a stable base of support and brace your midsection before initiating movement.';
  }
}

const PATTERN_TEMPLATES: Record<
  MovementPattern,
  { overview: string; steps: [string, string, string] }
> = {
  squat: {
    overview:
      'Knee-dominant lower-body lift emphasizing the quads and glutes through a deep, balanced squat.',
    steps: [
      'Set feet roughly shoulder-width apart with toes turned slightly out, stacking ribs over pelvis.',
      'Take a 360° breath, break at the hips and knees together, and lower under control until thighs reach parallel or comfortable depth.',
      'Keep your whole foot rooted and knees tracking over your toes as you drive straight up to full hip and knee extension.',
    ],
  },
  hinge: {
    overview:
      'Posterior-chain movement targeting the hamstrings, glutes, and spinal stabilizers by pushing the hips backward.',
    steps: [
      'Stand tall with a soft knee unlock, packed lats, and a neutral spine from head to tailbone.',
      'Push your hips straight back like closing a car door while keeping the load close to your legs until you feel a strong hamstring stretch.',
      'Drive your feet into the floor and squeeze your glutes to bring your hips forward to a tall lockout without leaning back.',
    ],
  },
  lunge: {
    overview:
      'Unilateral lower-body exercise building single-leg strength, hip stability, and knee control.',
    steps: [
      'Establish a hip-width staggered or step stance so your pelvis stays level rather than walking on a tightrope.',
      'Lower vertically under a 2-second count, keeping the front heel planted and front knee tracking smoothly over your midfoot.',
      'Drive forcefully through the working front foot to return to standing while keeping your torso tall and core braced.',
    ],
  },
  calf: {
    overview:
      'Ankle plantarflexion lift developing calf strength, Achilles stiffness, and lower-leg resilience.',
    steps: [
      'Position the balls of your feet securely on the platform or floor with knees either straight or slightly bent as prescribed.',
      'Lower your heels slowly into a full bottom stretch and pause for a beat to remove bounce.',
      'Press evenly through the big and little toe mounds to reach full peak contraction before repeating cleanly.',
    ],
  },
  horizontal_push: {
    overview:
      'Upper-body pushing pattern focused on the chest, front shoulders, and triceps away from the torso.',
    steps: [
      'Pull your shoulder blades gently back and down, planting your feet firmly into the floor for stability.',
      'Lower the weight with control toward mid-to-lower chest while keeping elbows angled roughly 45° from your sides.',
      'Press smoothly back up without losing shoulder position, exhaling through the sticking point.',
    ],
  },
  vertical_push: {
    overview:
      'Overhead pressing lift targeting the deltoids, upper chest, triceps, and overhead scapular control.',
    steps: [
      'Squeeze your glutes and brace your abs so your ribcage stays stacked down over your pelvis.',
      'Press smoothly straight overhead, moving your chin back slightly as needed so the load stacks over midfoot and shoulders.',
      'Lock out with biceps near your ears without flaring your ribs, then lower under steady control.',
    ],
  },
  horizontal_pull: {
    overview:
      'Rowing pattern strengthening the mid-back, lats, rear delts, and postural scapular retractors.',
    steps: [
      'Set a neutral spine and let your shoulder blades protract slightly forward at the start for a clean lat stretch.',
      'Initiate by driving your elbows backward toward your hip pockets rather than shrugging your traps.',
      'Pause briefly at full contraction with chest proud, then lower slowly until arms extend cleanly.',
    ],
  },
  vertical_pull: {
    overview:
      'Overhead pulling movement developing lat width, upper-back strength, and shoulder-blade depression.',
    steps: [
      'Begin from a comfortable overhead reach with shoulders active and torso braced rather than excessively arched.',
      'Think about pulling your elbows straight down to your sides as your chest lifts slightly to meet the line of pull.',
      'Control the return back to full arm extension on every rep without swinging or using body English.',
    ],
  },
  fly_raise: {
    overview:
      'Targeted shoulder and upper-torso isolation emphasizing constant muscular tension over heavy momentum.',
    steps: [
      'Adopt a tall stance or supported bench angle with a soft, locked elbow bend that stays fixed through the set.',
      'Sweep the load smoothly through the target arc until the working muscle reaches peak tension without shrugging.',
      'Resist gravity on a controlled 2-second lowering phase and stop just short of resting at the bottom.',
    ],
  },
  biceps: {
    overview:
      'Elbow-flexion isolation building biceps strength and forearm stability without torso swing.',
    steps: [
      'Pin your upper arms comfortably near your sides and keep your shoulders relaxed and packed down.',
      'Curl smoothly through a full arc without rocking your hips or letting your elbows drift upward unnecessarily.',
      'Squeeze briefly at peak flexion, then lower under control all the way to a gentle elbow lockout.',
    ],
  },
  triceps: {
    overview:
      'Elbow-extension isolation targeting the triceps while keeping upper-arm position locked.',
    steps: [
      'Fix your elbows in place—either tucked at your ribs or pointed steadily overhead/skyward.',
      'Extend cleanly through the forearm until the triceps fully lock out without flaring your elbows wide.',
      'Bend back slowly under control to maximize stretch before starting the next repetition.',
    ],
  },
  core: {
    overview:
      'Trunk-bracing exercise training anti-extension, anti-rotation, and spinal stability under load.',
    steps: [
      'Exhale slightly to tuck your ribs toward your pelvis and lightly squeeze your glutes.',
      'Perform the movement slowly without letting your lower back sag or torso twist away from center.',
      'Maintain steady, controlled nasal or braced breaths while holding tension cleanly in the midsection.',
    ],
  },
  neck: {
    overview:
      'Controlled cervical strengthening movement using light load and smooth, deliberate tempo.',
    steps: [
      'Position yourself smoothly off the bench or with light resistance so your neck moves freely without pinching.',
      'Guide your head through a controlled, pain-free range of motion with zero sudden jerks or ballistic bounce.',
      'Pause briefly at end range and return smoothly to neutral alignment on every repetition.',
    ],
  },
  mobility: {
    overview:
      'Guided mobility drill designed to restore joint range of motion, tissue glide, and relaxed breathing.',
    steps: [
      'Ease into the setup position slowly until you feel a mild-to-moderate, comfortable stretch without sharp pain.',
      'Hold or flow through end range while breathing slowly in through your nose and longer out through your mouth.',
      'Gently press into stability at the end range rather than forcing past your comfortable control.',
    ],
  },
  physical_therapy: {
    overview:
      'Prescribed physical therapy rehabilitation drill focused on controlled joint alignment, tendon resilience, and pain-free activation.',
    steps: [
      'Set your starting alignment calmly and confirm the target joint feels supported before initiating tension.',
      'Perform smooth, deliberate repetitions (or isometric holds) strictly within a comfortable, pain-free range of motion.',
      'Pause briefly at end range without compensating or rushing, following your clinician’s tempo and breathing cues.',
    ],
  },
};

/**
 * Generates a generalized, equipment- and pattern-aware how-to-perform guide for any exercise.
 */
export function buildLiftHowToGuide(def: ExerciseDef): LiftHowToGuide {
  const timed = isTimedExercise(def);
  const patternLabel = MOVEMENT_PATTERN_LABELS[def.movementPattern] ?? def.movementPattern;
  const keyCue = def.formCue?.trim() || null;

  if (def.movementPattern === 'mobility') {
    const base = PATTERN_TEMPLATES.mobility;
    return {
      patternLabel,
      overview: base.overview,
      steps: base.steps,
      keyCue,
      isTimed: true,
    };
  }

  if (/\b(carry|farmer|suitcase)\b/i.test(def.name)) {
    return {
      patternLabel,
      overview:
        'Loaded carry building total-body trunk stiffness, grip strength, and hip stability while walking under tension.',
      steps: [
        `${getLoadSetupPhrase(def)} Stand tall with shoulders stacked over hips and chin level.`,
        'Brace your midsection tightly and walk with crisp, controlled midfoot strides without leaning or swinging the load.',
        'Breathe steadily behind your brace for the full timed duration, then lower the weights cleanly with flat posture.',
      ],
      keyCue,
      isTimed: timed,
    };
  }

  if (/\b(plank|hold|wall sit|dead hang|l-sit)\b/i.test(def.name)) {
    return {
      patternLabel,
      overview:
        'Isometric hold building muscular endurance, joint alignment, and sustained core/postural bracing.',
      steps: [
        `${getLoadSetupPhrase(def)} Align your joints smoothly before starting the clock.`,
        'Create active full-body tension so your hips, ribs, and shoulders stay locked in the target posture without sagging.',
        'Maintain calm, steady breathing throughout the hold until the target seconds elapse.',
      ],
      keyCue,
      isTimed: true,
    };
  }

  if (/\b(bridge|thrust)\b/i.test(def.name)) {
    return {
      patternLabel,
      overview:
        'Glute-focused hip extension lift building strong hip lockout power without straining the lower back.',
    steps: [
        `${getLoadSetupPhrase(def)} Place feet flat so shins stand roughly vertical at peak hip height.`,
        'Keep ribs tucked slightly down and drive evenly through your heels to lift hips to full glute contraction.',
        'Pause briefly at the top without over-arching your low back, then lower smoothly under control.',
      ],
      keyCue,
      isTimed: timed,
    };
  }

  if (def.loadType === 'machine' && /\b(extension|curl|abduction)\b/i.test(def.name)) {
    return {
      patternLabel,
      overview:
        'Guided machine isolation emphasizing targeted muscle tension with consistent resistance across the full range.',
      steps: [
        'Align the machine pivot or pads cleanly with your working joint and secure yourself snugly against the seat.',
        'Move smoothly through the full working range without using torso momentum or slamming the weight stack.',
        'Hold peak contraction briefly, then take a controlled 2-second lowering phase back to the start.',
      ],
      keyCue,
      isTimed: timed,
    };
  }

  const base = PATTERN_TEMPLATES[def.movementPattern] ?? PATTERN_TEMPLATES.core;
  const setupWithEquipment = `${getLoadSetupPhrase(def)} ${base.steps[0]}`;

  return {
    patternLabel,
    overview: base.overview,
    steps: [setupWithEquipment, base.steps[1], base.steps[2]],
    keyCue,
    isTimed: timed,
  };
}

/**
 * Formats a session's completed working sets cleanly into one readable string.
 */
export function formatSetBreakdown(
  workingSets: WorkoutSet[],
  def: ExerciseDef,
  units: Units,
  isTimed: boolean
): string {
  if (workingSets.length === 0) return '';

  if (isTimed) {
    const allZero = workingSets.every((s) => s.weight === 0);
    if (allZero) {
      return workingSets.map((s) => `${s.reps}s`).join(', ');
    }
    const firstWeight = workingSets[0].weight;
    const sameWeight = workingSets.every((s) => s.weight === firstWeight);
    if (sameWeight) {
      return `${formatWeightDisplay(firstWeight, def.loadType, units, def.dumbbellMode)} × ${workingSets
        .map((s) => `${s.reps}s`)
        .join(', ')}`;
    }
    return workingSets
      .map(
        (s) => `${formatWeightDisplay(s.weight, def.loadType, units, def.dumbbellMode)} × ${s.reps}s`
      )
      .join(' · ');
  }

  const firstWeight = workingSets[0].weight;
  const sameWeight = workingSets.every((s) => s.weight === firstWeight);
  if (sameWeight) {
    return `${formatWeightDisplay(firstWeight, def.loadType, units, def.dumbbellMode)} × ${workingSets
      .map((s) => s.reps)
      .join(', ')}`;
  }

  return workingSets
    .map((s) => `${formatWeightDisplay(s.weight, def.loadType, units, def.dumbbellMode)} × ${s.reps}`)
    .join(' · ');
}

export interface LiftSessionSummary {
  workoutId: string;
  completedAt: string;
  dateLabel: string;
  relativeTime: string;
  effortRating: EffortRating | null;
  workingSets: WorkoutSet[];
  setSummary: string;
  topSetDisplay: string;
  totalVolume: number;
  totalReps: number;
  bestEstimated1RM: number;
  hadPr: boolean;
}

export interface LiftBestSet {
  display: string;
  dateLabel: string;
  estimated1RM: number;
}

export interface LiftHistorySnapshot {
  totalSessions: number;
  lastSession: LiftSessionSummary | null;
  recentSessions: LiftSessionSummary[];
  allTimeBestSet: LiftBestSet | null;
  weightDeltaFromPrev: number | null;
  repDeltaFromPrev: number | null;
}

/**
 * Builds an at-a-glance historical performance snapshot for a single exercise.
 */
export function buildLiftHistorySnapshot(
  def: ExerciseDef,
  completedWorkouts: Workout[],
  units: Units,
  maxRecentSessions = 4
): LiftHistorySnapshot {
  const history = getExerciseHistory(def.id, completedWorkouts);
  if (history.length === 0) {
    return {
      totalSessions: 0,
      lastSession: null,
      recentSessions: [],
      allTimeBestSet: null,
      weightDeltaFromPrev: null,
      repDeltaFromPrev: null,
    };
  }

  const timed = isTimedExercise(def);

  const recentSessions: LiftSessionSummary[] = history
    .slice(0, Math.max(1, maxRecentSessions))
    .map((entry) => {
      const topSetDisplay = timed
        ? entry.topWeight > 0
          ? `${formatWeightDisplay(entry.topWeight, def.loadType, units, def.dumbbellMode)} × ${
              entry.topReps
            }s`
          : `${entry.topReps}s`
        : `${formatWeightDisplay(entry.topWeight, def.loadType, units, def.dumbbellMode)} × ${
            entry.topReps
          }`;

      return {
        workoutId: entry.workoutId,
        completedAt: entry.completedAt,
        dateLabel: formatDateShort(entry.completedAt),
        relativeTime: formatRelativeTime(entry.completedAt),
        effortRating: entry.effortRating,
        workingSets: entry.workingSets,
        setSummary: formatSetBreakdown(entry.workingSets, def, units, timed),
        topSetDisplay,
        totalVolume: Math.round(entry.totalVolume),
        totalReps: entry.workingSets.reduce((sum, s) => sum + (Number(s.reps) || 0), 0),
        bestEstimated1RM: entry.bestEstimated1RM,
        hadPr: entry.workingSets.some((s) => s.isPr),
      };
    });

  // Compute all-time best set across the entire logged history
  let allTimeBestSet: LiftBestSet | null = null;
  if (timed) {
    let bestSet: WorkoutSet | null = null;
    let bestDate = '';
    for (const entry of history) {
      for (const s of entry.workingSets) {
        if (
          !bestSet ||
          s.weight > bestSet.weight ||
          (s.weight === bestSet.weight && s.reps > bestSet.reps)
        ) {
          bestSet = s;
          bestDate = entry.completedAt;
        }
      }
    }
    if (bestSet) {
      allTimeBestSet = {
        display:
          bestSet.weight > 0
            ? `${formatWeightDisplay(bestSet.weight, def.loadType, units, def.dumbbellMode)} × ${
                bestSet.reps
              }s`
            : `${bestSet.reps}s`,
        dateLabel: formatDateShort(bestDate),
        estimated1RM: 0,
      };
    }
  } else {
    const hasWeightedSet = history.some((entry) => entry.workingSets.some((s) => s.weight > 0));
    if (hasWeightedSet) {
      let bestSet: WorkoutSet | null = null;
      let bestE1rm = -1;
      let bestDate = '';
      for (const entry of history) {
        for (const s of entry.workingSets) {
          const e1rm = estimate1RM(s.weight, s.reps);
          if (
            !bestSet ||
            e1rm > bestE1rm ||
            (e1rm === bestE1rm &&
              (s.weight > bestSet.weight || (s.weight === bestSet.weight && s.reps > bestSet.reps)))
          ) {
            bestSet = s;
            bestE1rm = e1rm;
            bestDate = entry.completedAt;
          }
        }
      }
      if (bestSet) {
        allTimeBestSet = {
          display: `${formatWeightDisplay(
            bestSet.weight,
            def.loadType,
            units,
            def.dumbbellMode
          )} × ${bestSet.reps}`,
          dateLabel: formatDateShort(bestDate),
          estimated1RM: Math.max(0, bestE1rm),
        };
      }
    } else {
      let bestSet: WorkoutSet | null = null;
      let bestDate = '';
      for (const entry of history) {
        for (const s of entry.workingSets) {
          if (!bestSet || s.reps > bestSet.reps) {
            bestSet = s;
            bestDate = entry.completedAt;
          }
        }
      }
      if (bestSet) {
        allTimeBestSet = {
          display: `BW × ${bestSet.reps}`,
          dateLabel: formatDateShort(bestDate),
          estimated1RM: 0,
        };
      }
    }
  }

  let weightDeltaFromPrev: number | null = null;
  let repDeltaFromPrev: number | null = null;
  if (history.length >= 2) {
    weightDeltaFromPrev = Math.round((history[0].topWeight - history[1].topWeight) * 10) / 10;
    if (history[0].topWeight === history[1].topWeight) {
      repDeltaFromPrev = history[0].topReps - history[1].topReps;
    }
  }

  return {
    totalSessions: history.length,
    lastSession: recentSessions[0] ?? null,
    recentSessions,
    allTimeBestSet,
    weightDeltaFromPrev,
    repDeltaFromPrev,
  };
}
