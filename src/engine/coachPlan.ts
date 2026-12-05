import type {
  AthleteComplianceStats,
  PlanTemplate,
  PlanTemplateItem,
} from '../types/coach';
import type { PlannedWorkout, RunningPaceProfile } from '../types/running';
import { addDaysToDateString, toLocalDateString } from './hybridPlan';
import { estimateRunWorkoutTotals, RUN_WORKOUT_TEMPLATES } from './runningZones';

const INVITE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates an 8-char human-friendly invite code (`FND-XXXX`) avoiding 0/O/1/I ambiguity.
 */
export function generateInviteCode(): string {
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += INVITE_CHARS[Math.floor(Math.random() * INVITE_CHARS.length)];
  }
  return `FND-${suffix}`;
}

function buildWorkoutId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Expands a relative multi-week PlanTemplate into concrete dated PlannedWorkouts
 * for one or more athletes on the coach's roster.
 */
export function expandTemplateToPlannedWorkouts(params: {
  template: Pick<PlanTemplate, 'items'>;
  startMondayDate: string;
  athleteIds: string[];
  coachId: string;
  groupId?: string | null;
  paceProfile?: RunningPaceProfile | null;
}): Array<PlannedWorkout & { userId: string }> {
  const { template, startMondayDate, athleteIds, coachId, groupId = null, paceProfile } = params;
  const now = new Date().toISOString();
  const out: Array<PlannedWorkout & { userId: string }> = [];

  for (const athleteId of athleteIds) {
    for (const item of template.items) {
      const dayDelta = Math.max(0, item.weekOffset) * 7 + Math.max(0, Math.min(6, item.dayOfWeek));
      const scheduledDate = addDaysToDateString(startMondayDate, dayDelta);
      const runTotals =
        item.sport === 'run' && item.steps?.length
          ? estimateRunWorkoutTotals(item.steps, paceProfile)
          : { distanceMeters: null, durationSec: null };

      out.push({
        id: buildWorkoutId('coach'),
        userId: athleteId,
        scheduledDate,
        sport: item.sport,
        title: item.title,
        notes: item.notes ?? '',
        status: 'planned',
        runCategory: item.runCategory,
        priority: item.priority,
        estimatedDistanceMeters: runTotals.distanceMeters,
        estimatedDurationSec: runTotals.durationSec,
        steps: item.steps ? JSON.parse(JSON.stringify(item.steps)) : undefined,
        strengthDayKey: item.strengthDayKey,
        coachId,
        groupId,
        coachComment: item.notes ?? '',
        athleteComment: '',
        athleteRpe: null,
        updatedAt: now,
      });
    }
  }

  return out;
}

/**
 * Computes running adherence, completed strength count, and athlete feedback metrics
 * across a date window (e.g. last 14 days through today).
 */
export function computeAthleteCompliance(
  plannedWorkouts: PlannedWorkout[],
  completedLifts: Array<{ completedAt: string }>,
  windowStartDate: string,
  todayDate: string
): AthleteComplianceStats {
  let plannedRuns = 0;
  let completedRuns = 0;
  let skippedRuns = 0;
  let recentFeedbackCount = 0;

  for (const pw of plannedWorkouts) {
    const inWindow = pw.scheduledDate >= windowStartDate && pw.scheduledDate <= todayDate;
    if (!inWindow) continue;

    if (pw.athleteRpe != null || (pw.athleteComment && pw.athleteComment.trim().length > 0)) {
      recentFeedbackCount++;
    }

    if (pw.sport === 'run') {
      plannedRuns++;
      if (pw.status === 'completed') completedRuns++;
      else if (pw.status === 'skipped') skippedRuns++;
    }
  }

  const completedLiftsInWindow = completedLifts.filter((l) => {
    const parsed = l.completedAt ? new Date(l.completedAt) : null;
    const datePart =
      parsed && !Number.isNaN(parsed.getTime())
        ? toLocalDateString(parsed)
        : (l.completedAt || '').slice(0, 10);
    return datePart >= windowStartDate && datePart <= todayDate;
  }).length;

  const adherencePct =
    plannedRuns > 0 ? Math.round((completedRuns / plannedRuns) * 100) : null;

  return {
    plannedRuns,
    completedRuns,
    skippedRuns,
    adherencePct,
    completedLifts: completedLiftsInWindow,
    recentFeedbackCount,
  };
}

function templateSteps(templateId: string) {
  const found = RUN_WORKOUT_TEMPLATES.find((t) => t.id === templateId);
  return found ? found.buildSteps('mi') : [];
}

export const STARTER_COACH_TEMPLATES: Array<{
  name: string;
  description: string;
  weeks: number;
  items: PlanTemplateItem[];
}> = [
  {
    name: '1-Week Hybrid Marathon Block',
    description:
      'Tuesday threshold tempo, Wednesday upper/posture lift, Friday low-DOMS lower lift, Sunday progression long run.',
    weeks: 1,
    items: [
      {
        id: 'hm-mon',
        weekOffset: 0,
        dayOfWeek: 0,
        sport: 'run',
        title: 'Easy Aerobic 4 mi',
        notes: 'Keep effort conversational.',
        runCategory: 'easy',
        priority: 'easy',
        steps: templateSteps('easy'),
      },
      {
        id: 'hm-tue',
        weekOffset: 0,
        dayOfWeek: 1,
        sport: 'run',
        title: '20-Min Threshold Tempo',
        notes: 'Smooth rhythm around threshold pace.',
        runCategory: 'tempo',
        priority: 'key',
        steps: templateSteps('tempo'),
      },
      {
        id: 'hm-wed',
        weekOffset: 0,
        dayOfWeek: 2,
        sport: 'strength',
        title: 'Upper Posture & Trunk',
        notes: 'Upper pull/push & trunk stability — Foundry auto-adapts to your gym.',
        strengthDayKey: 'runner_upper',
      },
      {
        id: 'hm-fri',
        weekOffset: 0,
        dayOfWeek: 4,
        sport: 'strength',
        title: 'Lower Stability & Power',
        notes: 'Low-DOMS pre-long-run lower session.',
        strengthDayKey: 'runner_lower',
      },
      {
        id: 'hm-sun',
        weekOffset: 0,
        dayOfWeek: 6,
        sport: 'run',
        title: 'Progression Long Run',
        notes: '9 mi relaxed, final 3 mi at marathon rhythm.',
        runCategory: 'long_run',
        priority: 'long_run',
        steps: templateSteps('long_run'),
      },
    ],
  },
  {
    name: '1-Week XC / Track Speed & Strength',
    description:
      'Tuesday 6×800m track intervals, Wednesday strength legs/core, Friday mobility prep, Saturday long run.',
    weeks: 1,
    items: [
      {
        id: 'xc-mon',
        weekOffset: 0,
        dayOfWeek: 0,
        sport: 'run',
        title: 'Easy Shakeout + Strides',
        notes: '4×100m light strides after.',
        runCategory: 'easy',
        priority: 'easy',
        steps: templateSteps('easy'),
      },
      {
        id: 'xc-tue',
        weekOffset: 0,
        dayOfWeek: 1,
        sport: 'run',
        title: 'Track Intervals (6 × 800m)',
        notes: 'Even splits with 400m jog recovery.',
        runCategory: 'workout',
        priority: 'key',
        steps: templateSteps('track_800s'),
      },
      {
        id: 'xc-wed',
        weekOffset: 0,
        dayOfWeek: 2,
        sport: 'strength',
        title: 'Foundational Strength & Core',
        notes: 'Balanced lower + core session adapted to athlete equipment.',
        strengthDayKey: 'full_a',
      },
      {
        id: 'xc-fri',
        weekOffset: 0,
        dayOfWeek: 4,
        sport: 'mobility',
        title: 'Pre-Long-Run Stretching & Mobility',
        notes: 'Hip flexors, ankles & thoracic mobility.',
        strengthDayKey: 'mobility',
      },
      {
        id: 'xc-sat',
        weekOffset: 0,
        dayOfWeek: 5,
        sport: 'run',
        title: 'Aerobic Long Run',
        notes: 'Relaxed aerobic endurance.',
        runCategory: 'long_run',
        priority: 'long_run',
        steps: templateSteps('long_run'),
      },
    ],
  },
];
