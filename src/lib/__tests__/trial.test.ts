import { describe, expect, it } from 'vitest';
import {
  computeTrialStatus,
  formatTrialCountdown,
  TRIAL_DURATION_MS,
} from '../trial';

describe('7-day free trial status & formatting', () => {
  const startIso = '2026-12-01T12:00:00.000Z';
  const startMs = new Date(startIso).getTime();

  it('never locks demo, authenticated, local-only, or unstarted states', () => {
    expect(
      computeTrialStatus({
        userId: null,
        demoMode: true,
        isCloudConfigured: true,
        trialStartedAt: '2020-01-01T00:00:00.000Z',
        nowMs: startMs,
      })
    ).toMatchObject({ mode: 'demo', isLocked: false });

    expect(
      computeTrialStatus({
        userId: 'user-123',
        demoMode: false,
        isCloudConfigured: true,
        trialStartedAt: '2020-01-01T00:00:00.000Z',
        nowMs: startMs,
      })
    ).toMatchObject({ mode: 'authenticated', isLocked: false });

    expect(
      computeTrialStatus({
        userId: null,
        demoMode: false,
        isCloudConfigured: false,
        trialStartedAt: '2020-01-01T00:00:00.000Z',
        nowMs: startMs,
      })
    ).toMatchObject({ mode: 'local_only_no_cloud', isLocked: false });

    expect(
      computeTrialStatus({
        userId: null,
        demoMode: false,
        isCloudConfigured: true,
        trialStartedAt: null,
        nowMs: startMs,
      })
    ).toMatchObject({ mode: 'not_started', isLocked: false });
  });

  it('tracks active 7-day countdown accurately and formats days vs hours', () => {
    const justStarted = computeTrialStatus({
      userId: null,
      demoMode: false,
      isCloudConfigured: true,
      trialStartedAt: startIso,
      nowMs: startMs + 60_000,
    });
    expect(justStarted.mode).toBe('active');
    expect(justStarted.isLocked).toBe(false);
    expect(justStarted.remainingDaysCeil).toBe(7);
    expect(formatTrialCountdown(justStarted)).toBe('7 days left');

    const finalDay = computeTrialStatus({
      userId: null,
      demoMode: false,
      isCloudConfigured: true,
      trialStartedAt: startIso,
      nowMs: startMs + TRIAL_DURATION_MS - 6 * 60 * 60 * 1000,
    });
    expect(finalDay.mode).toBe('active');
    expect(finalDay.remainingHoursCeil).toBe(6);
    expect(formatTrialCountdown(finalDay)).toBe('6 hours left');

    const finalMinutes = computeTrialStatus({
      userId: null,
      demoMode: false,
      isCloudConfigured: true,
      trialStartedAt: startIso,
      nowMs: startMs + TRIAL_DURATION_MS - 20 * 60 * 1000,
    });
    expect(finalMinutes.mode).toBe('active');
    expect(formatTrialCountdown(finalMinutes)).toBe('< 1 hour left');
  });

  it('locks precisely at or past the 168-hour boundary', () => {
    const expiredAtBoundary = computeTrialStatus({
      userId: null,
      demoMode: false,
      isCloudConfigured: true,
      trialStartedAt: startIso,
      nowMs: startMs + TRIAL_DURATION_MS,
    });
    expect(expiredAtBoundary).toMatchObject({
      mode: 'expired',
      isLocked: true,
      remainingMs: 0,
    });
    expect(formatTrialCountdown(expiredAtBoundary)).toBe('');
  });

  it('uses local_only_no_cloud mode on native platforms when signed out', () => {
    expect(
      computeTrialStatus({
        userId: null,
        demoMode: false,
        isCloudConfigured: true,
        trialStartedAt: '2020-01-01T00:00:00.000Z',
        isNative: true,
        nowMs: startMs,
      })
    ).toMatchObject({ mode: 'local_only_no_cloud', isLocked: false });
  });
});
