import { describe, expect, it, vi } from 'vitest';
import {
  buildMilestoneFilename,
  buildMilestoneShareCaption,
  renderMilestoneCardToCanvas,
  type MilestoneCardData,
} from '../shareCard';

const SAMPLE_DATA: MilestoneCardData = {
  emoji: '🚗',
  headline: "So far, you've lifted about 22 Volkswagens — crushing it!",
  totalVolumeLabel: '66,000 lbs',
  totalLbs: 66000,
  sessionsCount: 28,
  weeklyStreak: 6,
  prs30d: 4,
  units: 'lbs',
  dateYmd: '2026-12-13',
};

describe('Shareable Milestone Card helpers', () => {
  it('formats share caption and filename cleanly', () => {
    const filename = buildMilestoneFilename(SAMPLE_DATA);
    expect(filename).toBe('foundry-milestone-2026-12-13.png');

    const caption = buildMilestoneShareCaption(SAMPLE_DATA);
    expect(caption).toContain('22 Volkswagens');
    expect(caption).toContain('66,000 lbs');
    expect(caption).toContain('28 sessions');
    expect(caption).toContain('6-week streak');
    expect(caption).toContain('4 PRs in 30d');
    expect(caption).toContain('https://foundrylift.com');

    const withTopPr = buildMilestoneShareCaption({
      ...SAMPLE_DATA,
      topPrLabel: 'Bench 225 lbs × 5',
    });
    expect(withTopPr).toContain('Top recent PR: Bench 225 lbs × 5');
  });

  it('renders 1080x1350 milestone card onto 2D canvas across dark, ember, and light themes', () => {
    for (const theme of ['dark', 'ember', 'light'] as const) {
      const fillText = vi.fn();
      const fillRect = vi.fn();
      const ctx = {
        createLinearGradient: () => ({ addColorStop: vi.fn() }),
        fillRect,
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        closePath: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        fillText,
        measureText: (txt: string) => ({ width: txt.length * 24 }),
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineCap: 'butt',
        font: '',
        textBaseline: 'alphabetic',
      } as unknown as CanvasRenderingContext2D;

      const fakeCanvas = {
        width: 0,
        height: 0,
        getContext: () => ctx,
      } as unknown as HTMLCanvasElement;

      renderMilestoneCardToCanvas(fakeCanvas, { ...SAMPLE_DATA, theme });

      expect(fakeCanvas.width).toBe(1080);
      expect(fakeCanvas.height).toBe(1350);
      expect(fillRect).toHaveBeenCalledWith(0, 0, 1080, 1350);
      expect(fillText).toHaveBeenCalledWith(
        expect.stringContaining('FOUNDRY'),
        expect.any(Number),
        expect.any(Number)
      );
      expect(fillText).toHaveBeenCalledWith(
        '66,000 lbs',
        expect.any(Number),
        expect.any(Number)
      );
    }
  });
});
