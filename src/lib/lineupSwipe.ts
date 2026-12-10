import type { LineupSwipeAction, UserSettings } from '../types/workout';
import { isNativePlatform } from './nativePlatform';

export const DESKTOP_LINEUP_MEDIA_QUERY =
  '(min-width: 1024px), (hover: hover) and (pointer: fine)';

export function shouldUseDesktopLineupButtons(): boolean {
  if (isNativePlatform()) return false;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(DESKTOP_LINEUP_MEDIA_QUERY).matches;
}

export const DEFAULT_SWIPE_LEFT_ACTION: LineupSwipeAction = 'swap';
export const DEFAULT_SWIPE_RIGHT_ACTION: LineupSwipeAction = 'remove';

export const SWIPE_LOCK_PX = 12;
export const SWIPE_COMMIT_PX = 80;
export const SWIPE_MAX_PX = 136;

export const LINEUP_SWIPE_OPTIONS: Array<{
  id: LineupSwipeAction;
  label: string;
  shortLabel: string;
}> = [
  { id: 'swap', label: 'Exchange Lift', shortLabel: 'Exchange' },
  { id: 'remove', label: 'Remove from Lineup', shortLabel: 'Remove' },
  { id: 'pin', label: 'Pin / Unpin Staple', shortLabel: 'Pin' },
  { id: 'none', label: 'Off', shortLabel: 'Off' },
];

const VALID_ACTIONS = new Set<LineupSwipeAction>(['swap', 'remove', 'pin', 'none']);

export function resolveLineupSwipeConfig(
  settings?: Pick<UserSettings, 'lineupSwipeLeftAction' | 'lineupSwipeRightAction'> | null
): { left: LineupSwipeAction; right: LineupSwipeAction } {
  const rawLeft = settings?.lineupSwipeLeftAction;
  const rawRight = settings?.lineupSwipeRightAction;
  return {
    left: rawLeft && VALID_ACTIONS.has(rawLeft) ? rawLeft : DEFAULT_SWIPE_LEFT_ACTION,
    right: rawRight && VALID_ACTIONS.has(rawRight) ? rawRight : DEFAULT_SWIPE_RIGHT_ACTION,
  };
}

export function computeSwipeOffset(
  rawDx: number,
  config: { left: LineupSwipeAction; right: LineupSwipeAction },
  canRemove: boolean
): {
  offsetX: number;
  direction: 'left' | 'right' | null;
  action: LineupSwipeAction;
  isBlocked: boolean;
  isArmed: boolean;
} {
  if (rawDx === 0) {
    return {
      offsetX: 0,
      direction: null,
      action: 'none',
      isBlocked: false,
      isArmed: false,
    };
  }

  const direction: 'left' | 'right' = rawDx < 0 ? 'left' : 'right';
  const action = direction === 'left' ? config.left : config.right;
  const isBlocked = action === 'none' || (action === 'remove' && !canRemove);

  if (isBlocked) {
    const resisted = Math.max(-28, Math.min(28, Math.round(rawDx * 0.18)));
    return {
      offsetX: resisted,
      direction,
      action,
      isBlocked: true,
      isArmed: false,
    };
  }

  const abs = Math.abs(rawDx);
  const dist =
    abs <= SWIPE_COMMIT_PX
      ? abs
      : Math.min(SWIPE_MAX_PX, Math.round(SWIPE_COMMIT_PX + (abs - SWIPE_COMMIT_PX) * 0.35));
  const offsetX = rawDx < 0 ? -dist : dist;

  return {
    offsetX,
    direction,
    action,
    isBlocked: false,
    isArmed: Math.abs(offsetX) >= SWIPE_COMMIT_PX,
  };
}

function getActionShortLabel(action: LineupSwipeAction): string {
  return LINEUP_SWIPE_OPTIONS.find((opt) => opt.id === action)?.shortLabel ?? 'Off';
}

export function formatLineupSwipeHint(
  config: { left: LineupSwipeAction; right: LineupSwipeAction },
  canReorder: boolean
): string {
  const parts: string[] = [];
  if (config.left !== 'none') {
    parts.push(`← ${getActionShortLabel(config.left)}`);
  }
  if (config.right !== 'none') {
    parts.push(`→ ${getActionShortLabel(config.right)}`);
  }

  if (parts.length === 0) {
    return canReorder
      ? 'Hold & drag any lift (or grip handle) to reorder'
      : 'Enable swipe actions in Swipes to edit lifts';
  }

  const swipeText = `Swipe ${parts.join(' · ')}`;
  return canReorder ? `${swipeText} · Hold to reorder` : swipeText;
}
