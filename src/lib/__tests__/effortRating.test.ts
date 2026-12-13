import { describe, expect, it } from 'vitest';
import {
  getEffortPromptLabel,
  getEffortRatingMeta,
  getEffortRatingOptions,
  getSessionRpeMeta,
  isMobilityContext,
  sanitizeSessionRpe,
} from '../effortRating';

describe('effortRating & sessionRpe helpers', () => {
  it('detects mobility context from either exercise movementPattern or workout dayKey', () => {
    expect(isMobilityContext({ movementPattern: 'mobility' }, 'push')).toBe(true);
    expect(isMobilityContext({ movementPattern: 'squat' }, 'mobility')).toBe(true);
    expect(isMobilityContext(null, 'mobility')).toBe(true);
    expect(isMobilityContext({ movementPattern: 'squat' }, 'legs')).toBe(false);
    expect(isMobilityContext(null, 'legs')).toBe(false);
  });

  it('returns mobility-specific feel options and prompt label vs strength effort labels', () => {
    expect(getEffortPromptLabel(false)).toBe('Effort');
    expect(getEffortPromptLabel(true)).toBe('How it felt');

    expect(getEffortRatingOptions(false).map((o) => o.label)).toEqual([
      'Easy',
      '1–2 RIR',
      'Hard',
    ]);
    expect(getEffortRatingOptions(true).map((o) => o.label)).toEqual([
      'Felt Loose',
      'Good Stretch',
      'Very Tight',
    ]);

    expect(getEffortRatingMeta('hard', false)?.label).toBe('Hard');
    expect(getEffortRatingMeta('hard', true)?.label).toBe('Very Tight');
    expect(getEffortRatingMeta(null, true)).toBeNull();
  });

  it('sanitizes session RPE values cleanly to integer 1..10 or null', () => {
    expect(sanitizeSessionRpe(null)).toBeNull();
    expect(sanitizeSessionRpe(undefined)).toBeNull();
    expect(sanitizeSessionRpe('')).toBeNull();
    expect(sanitizeSessionRpe(Number.NaN)).toBeNull();
    expect(sanitizeSessionRpe(0)).toBeNull();
    expect(sanitizeSessionRpe(11)).toBeNull();
    expect(sanitizeSessionRpe(1)).toBe(1);
    expect(sanitizeSessionRpe('7')).toBe(7);
    expect(sanitizeSessionRpe(8.4)).toBe(8);
    expect(sanitizeSessionRpe(10)).toBe(10);
  });

  it('maps session RPE scores to descriptive intensity metadata', () => {
    expect(getSessionRpeMeta(null)).toBeNull();
    expect(getSessionRpeMeta(2)?.label).toBe('Very Light');
    expect(getSessionRpeMeta(4)?.label).toBe('Light');
    expect(getSessionRpeMeta(6)?.label).toBe('Moderate');
    expect(getSessionRpeMeta(8)?.label).toBe('Hard');
    expect(getSessionRpeMeta(9)?.label).toBe('Very Hard');
    expect(getSessionRpeMeta(10)?.label).toBe('Max Effort');
  });
});
