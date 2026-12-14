import { describe, expect, it } from 'vitest';
import type { PlannedWorkout } from '../../types/running';
import {
  buildFoundryCalendarIcs,
  escapeIcsText,
  formatCalendarFeedUrl,
  formatWebcalUrl,
} from '../calendarFeed';

describe('calendarFeed .ics builder & URL helpers', () => {
  it('formats HTTPS and webcal feed URLs consistently', () => {
    const token = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
    expect(formatCalendarFeedUrl(token)).toBe(
      `https://app.foundrylift.com/calendar/${token}.ics`
    );
    expect(formatWebcalUrl(token)).toBe(
      `webcal://app.foundrylift.com/calendar/${token}.ics`
    );
  });

  it('escapes RFC 5545 special characters in text fields', () => {
    expect(escapeIcsText('Push, Pull; Legs\nZone 2\\Tempo')).toBe(
      'Push\\, Pull\\; Legs\\nZone 2\\\\Tempo'
    );
  });

  it('builds valid VCALENDAR output with all-day, timed+VALARM, completed, and excludes skipped workouts', () => {
    const workouts: PlannedWorkout[] = [
      {
        id: 'pw-timed',
        scheduledDate: '2026-12-16',
        sport: 'strength',
        title: 'Push Day, Heavy',
        notes: 'Focus on paused bench; lockouts',
        status: 'planned',
        estimatedDurationSec: 3600,
        reminderEnabled: true,
        reminderTime: '06:30',
        updatedAt: '2026-12-14T12:00:00.000Z',
      },
      {
        id: 'pw-allday',
        scheduledDate: '2026-12-17',
        sport: 'run',
        title: 'Easy Aerobic Run',
        notes: '',
        status: 'completed',
        updatedAt: '2026-12-14T12:00:00.000Z',
      },
      {
        id: 'pw-skipped',
        scheduledDate: '2026-12-18',
        sport: 'mobility',
        title: 'Skipped Mobility',
        notes: 'Skip me',
        status: 'skipped',
        updatedAt: '2026-12-14T12:00:00.000Z',
      },
    ];

    const ics = buildFoundryCalendarIcs(workouts, {
      calendarName: 'Foundry, Plan; 2026',
      now: new Date('2026-12-14T15:30:00.000Z'),
    });

    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain('X-WR-CALNAME:Foundry\\, Plan\\; 2026');
    expect(ics).toContain('DTSTAMP:20261214T153000Z');

    // Timed event with 15-min VALARM
    expect(ics).toContain('UID:foundry-pw-timed@foundrylift.com');
    expect(ics).toContain('DTSTART:20261216T063000');
    expect(ics).toContain('DTEND:20261216T073000');
    expect(ics).toContain('SUMMARY:Push Day\\, Heavy');
    expect(ics).toContain('DESCRIPTION:Sport: STRENGTH\\nNotes: Focus on paused bench\\; lockouts');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('TRIGGER:-PT15M');

    // All-day completed event
    expect(ics).toContain('UID:foundry-pw-allday@foundrylift.com');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261217');
    expect(ics).toContain('DTEND;VALUE=DATE:20261218');
    expect(ics).toContain('SUMMARY:[Done] Easy Aerobic Run');

    // Skipped workouts excluded
    expect(ics).not.toContain('pw-skipped');
    expect(ics).not.toContain('Skipped Mobility');
  });
});
