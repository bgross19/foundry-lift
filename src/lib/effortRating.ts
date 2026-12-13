import type { EffortRating, ExerciseDef } from '../types/workout';

export interface EffortRatingOption {
  key: EffortRating;
  label: string;
  shortLabel: string;
  activeClass: string;
  badgeClass: string;
  hoverClass: string;
}

const STRENGTH_EFFORT_OPTIONS: readonly EffortRatingOption[] = [
  {
    key: 'easy',
    label: 'Easy',
    shortLabel: 'Easy',
    activeClass: 'bg-[var(--blue)] text-white',
    badgeClass: 'bg-[var(--blue-soft)] text-[var(--blue)]',
    hoverClass: 'hover:bg-[var(--blue-soft)] hover:text-[var(--blue)]',
  },
  {
    key: 'target',
    label: '1–2 RIR',
    shortLabel: '1–2 RIR',
    activeClass: 'bg-[var(--emerald)] text-white',
    badgeClass: 'bg-[var(--emerald-soft)] text-[var(--emerald)]',
    hoverClass: 'hover:bg-[var(--emerald-soft)] hover:text-[var(--emerald)]',
  },
  {
    key: 'hard',
    label: 'Hard',
    shortLabel: 'Hard',
    activeClass: 'bg-[var(--accent)] text-white',
    badgeClass: 'bg-[var(--accent-soft)] text-[var(--accent)]',
    hoverClass: 'hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]',
  },
];

const MOBILITY_FEEL_OPTIONS: readonly EffortRatingOption[] = [
  {
    key: 'easy',
    label: 'Felt Loose',
    shortLabel: 'Loose',
    activeClass: 'bg-[var(--blue)] text-white',
    badgeClass: 'bg-[var(--blue-soft)] text-[var(--blue)]',
    hoverClass: 'hover:bg-[var(--blue-soft)] hover:text-[var(--blue)]',
  },
  {
    key: 'target',
    label: 'Good Stretch',
    shortLabel: 'Good',
    activeClass: 'bg-[var(--emerald)] text-white',
    badgeClass: 'bg-[var(--emerald-soft)] text-[var(--emerald)]',
    hoverClass: 'hover:bg-[var(--emerald-soft)] hover:text-[var(--emerald)]',
  },
  {
    key: 'hard',
    label: 'Very Tight',
    shortLabel: 'Tight',
    activeClass: 'bg-[var(--accent)] text-white',
    badgeClass: 'bg-[var(--accent-soft)] text-[var(--accent)]',
    hoverClass: 'hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]',
  },
];

export const SESSION_RPE_VALUES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export interface SessionRpeMeta {
  value: number;
  label: string;
  badgeClass: string;
  activeClass: string;
}

export function isMobilityContext(
  exercise?: Pick<ExerciseDef, 'movementPattern'> | null,
  workoutDayKey?: string | null
): boolean {
  return exercise?.movementPattern === 'mobility' || workoutDayKey === 'mobility';
}

export function getEffortRatingOptions(isMobility: boolean): readonly EffortRatingOption[] {
  return isMobility ? MOBILITY_FEEL_OPTIONS : STRENGTH_EFFORT_OPTIONS;
}

export function getEffortPromptLabel(isMobility: boolean): string {
  return isMobility ? 'How it felt' : 'Effort';
}

export function getEffortRatingMeta(
  rating: EffortRating | null | undefined,
  isMobility: boolean
): EffortRatingOption | null {
  if (!rating) return null;
  const options = getEffortRatingOptions(isMobility);
  return options.find((opt) => opt.key === rating) ?? null;
}

export function sanitizeSessionRpe(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > 10) return null;
  return rounded;
}

export function sanitizePainScore(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 0 || rounded > 10) return null;
  return rounded;
}

export function getSessionRpeMeta(rpe: number | null | undefined): SessionRpeMeta | null {
  const valid = sanitizeSessionRpe(rpe);
  if (valid === null) return null;
  if (valid <= 2) {
    return {
      value: valid,
      label: 'Very Light',
      badgeClass: 'bg-[var(--blue-soft)] text-[var(--blue)]',
      activeClass: 'bg-[var(--blue)] text-white',
    };
  }
  if (valid <= 4) {
    return {
      value: valid,
      label: 'Light',
      badgeClass: 'bg-[var(--blue-soft)] text-[var(--blue)]',
      activeClass: 'bg-[var(--blue)] text-white',
    };
  }
  if (valid <= 6) {
    return {
      value: valid,
      label: 'Moderate',
      badgeClass: 'bg-[var(--emerald-soft)] text-[var(--emerald)]',
      activeClass: 'bg-[var(--emerald)] text-white',
    };
  }
  if (valid <= 8) {
    return {
      value: valid,
      label: 'Hard',
      badgeClass: 'bg-[var(--amber-soft)] text-[var(--amber)]',
      activeClass: 'bg-[var(--amber)] text-slate-950',
    };
  }
  if (valid === 9) {
    return {
      value: valid,
      label: 'Very Hard',
      badgeClass: 'bg-[var(--accent-soft)] text-[var(--accent)]',
      activeClass: 'bg-[var(--accent)] text-white',
    };
  }
  return {
    value: valid,
    label: 'Max Effort',
    badgeClass: 'bg-[var(--accent-soft)] text-[var(--accent)]',
    activeClass: 'bg-[var(--accent)] text-white',
  };
}
