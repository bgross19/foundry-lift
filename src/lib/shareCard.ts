import type { Units } from '../types/workout';

export type MilestoneCardTheme = 'dark' | 'light' | 'ember';

export interface MilestoneCardData {
  headline: string;
  emoji: string;
  totalVolumeLabel: string;
  totalLbs: number;
  sessionsCount: number;
  weeklyStreak: number;
  prs30d: number;
  topPrLabel?: string | null;
  units: Units;
  theme?: MilestoneCardTheme;
  dateYmd?: string;
}

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1350;

const THEME_PALETTES: Record<
  MilestoneCardTheme,
  {
    bgTop: string;
    bgBottom: string;
    cardBg: string;
    cardBorder: string;
    tileBg: string;
    tileBorder: string;
    accent: string;
    accentSoft: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
  }
> = {
  dark: {
    bgTop: '#0B0D12',
    bgBottom: '#161D2C',
    cardBg: '#141821',
    cardBorder: '#262E40',
    tileBg: '#1B2232',
    tileBorder: '#2C364D',
    accent: '#FF5A36',
    accentSoft: 'rgba(255, 90, 54, 0.16)',
    textPrimary: '#F3F6FC',
    textSecondary: '#B2BDCE',
    textMuted: '#7E8BA3',
  },
  ember: {
    bgTop: '#160B09',
    bgBottom: '#2B1410',
    cardBg: '#1F110E',
    cardBorder: '#472119',
    tileBg: '#2A1713',
    tileBorder: '#572A20',
    accent: '#FF6B47',
    accentSoft: 'rgba(255, 107, 71, 0.18)',
    textPrimary: '#FFF7F5',
    textSecondary: '#E7C5BE',
    textMuted: '#B38C84',
  },
  light: {
    bgTop: '#F4F6FA',
    bgBottom: '#E6ECF5',
    cardBg: '#FFFFFF',
    cardBorder: '#D8DEE9',
    tileBg: '#F4F6FA',
    tileBorder: '#DDE3EE',
    accent: '#E94A27',
    accentSoft: 'rgba(233, 74, 39, 0.12)',
    textPrimary: '#101828',
    textSecondary: '#475467',
    textMuted: '#667085',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i + 1).join(' ');
        current = rest ? `${current} ${rest}` : current;
        break;
      }
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

export function buildMilestoneFilename(data: MilestoneCardData): string {
  const datePart =
    data.dateYmd && /^\d{4}-\d{2}-\d{2}$/.test(data.dateYmd)
      ? data.dateYmd
      : new Date().toISOString().slice(0, 10);
  return `foundry-milestone-${datePart}.png`;
}

export function buildMilestoneShareCaption(data: MilestoneCardData): string {
  const streakPart =
    data.weeklyStreak > 0 ? ` · ${data.weeklyStreak}-week streak` : '';
  const prPart = data.topPrLabel
    ? ` · Top recent PR: ${data.topPrLabel}`
    : data.prs30d > 0
    ? ` · ${data.prs30d} PR${data.prs30d === 1 ? '' : 's'} in 30d`
    : '';
  return `${data.emoji} ${data.headline} (${data.totalVolumeLabel} across ${data.sessionsCount} sessions${streakPart}${prPart}) Tracked with Foundry at https://foundrylift.com`;
}

export function renderMilestoneCardToCanvas(
  canvas: HTMLCanvasElement,
  data: MilestoneCardData
): void {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const theme = data.theme ?? 'dark';
  const pal = THEME_PALETTES[theme];

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT);
  grad.addColorStop(0, pal.bgTop);
  grad.addColorStop(1, pal.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Subtle top accent glow bar
  ctx.fillStyle = pal.accentSoft;
  ctx.beginPath();
  ctx.arc(CARD_WIDTH * 0.85, 160, 340, 0, Math.PI * 2);
  ctx.fill();

  // Main surface frame
  const pad = 72;
  const frameX = pad;
  const frameY = pad;
  const frameW = CARD_WIDTH - pad * 2;
  const frameH = CARD_HEIGHT - pad * 2;
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 42);
  ctx.fillStyle = pal.cardBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = pal.cardBorder;
  ctx.stroke();

  const innerX = frameX + 64;
  const innerW = frameW - 128;

  // Brand Header
  drawRoundedRect(ctx, innerX, frameY + 60, 64, 64, 18);
  ctx.fillStyle = pal.accent;
  ctx.fill();

  // Stylized diagonal barbell icon
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(innerX + 20, frameY + 104);
  ctx.lineTo(innerX + 44, frameY + 80);
  ctx.stroke();

  ctx.fillStyle = pal.textPrimary;
  ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('FOUNDRY', innerX + 84, frameY + 84);

  ctx.fillStyle = pal.textMuted;
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.fillText('LIFETIME TRAINING MILESTONE', innerX + 84, frameY + 114);

  // Accent pill tag
  drawRoundedRect(ctx, innerX, frameY + 178, 380, 46, 23);
  ctx.fillStyle = pal.accentSoft;
  ctx.fill();
  ctx.fillStyle = pal.accent;
  ctx.font = '800 21px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('WEIGHT MOVED MILESTONE', innerX + 24, frameY + 201);

  // Emoji badge
  ctx.font = '96px -apple-system, BlinkMacSystemFont, "Apple Color Emoji", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(data.emoji || '🏋️', innerX, frameY + 265);

  // Big wrapped equivalency headline
  ctx.fillStyle = pal.textPrimary;
  ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.textBaseline = 'top';
  const lines = wrapLines(ctx, data.headline, innerW, 4);
  let textY = frameY + 400;
  for (const line of lines) {
    ctx.fillText(line, innerX, textY);
    textY += 68;
  }

  // Hero Total Tonnage readout
  const metricY = Math.max(textY + 42, frameY + 695);
  drawRoundedRect(ctx, innerX, metricY, innerW, 180, 28);
  ctx.fillStyle = pal.tileBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = pal.tileBorder;
  ctx.stroke();

  ctx.fillStyle = pal.textMuted;
  ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText('CUMULATIVE VOLUME', innerX + 36, metricY + 32);

  ctx.fillStyle = pal.accent;
  ctx.font = '900 66px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.fillText(data.totalVolumeLabel, innerX + 36, metricY + 72);

  // 3 Stat Tiles Row
  const tilesY = metricY + 212;
  const tileGap = 20;
  const tileW = (innerW - tileGap * 2) / 3;
  const tileH = 152;
  const tileItems = [
    {
      label: 'SESSIONS',
      value: String(data.sessionsCount),
    },
    {
      label: 'STREAK',
      value: `${data.weeklyStreak} wk${data.weeklyStreak === 1 ? '' : 's'}`,
    },
    {
      label: data.topPrLabel ? 'TOP PR' : '30D PRS',
      value: data.topPrLabel ? data.topPrLabel : String(data.prs30d),
    },
  ];

  tileItems.forEach((tile, idx) => {
    const tx = innerX + idx * (tileW + tileGap);
    drawRoundedRect(ctx, tx, tilesY, tileW, tileH, 22);
    ctx.fillStyle = pal.tileBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.tileBorder;
    ctx.stroke();

    ctx.fillStyle = pal.textMuted;
    ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(tile.label, tx + 24, tilesY + 28);

    ctx.fillStyle = pal.textPrimary;
    const valFontSize = tile.value.length > 10 ? 28 : 42;
    ctx.font = `800 ${valFontSize}px -apple-system, BlinkMacSystemFont, "Inter", sans-serif`;
    ctx.fillText(tile.value, tx + 24, tilesY + 68);
  });

  // Footer strip
  const footerY = frameY + frameH - 76;
  ctx.fillStyle = pal.textSecondary;
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Inter", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('foundrylift.com  ·  Pay once. Lift forever.', innerX, footerY);
}

export async function exportMilestoneCardBlob(
  data: MilestoneCardData
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  renderMilestoneCardToCanvas(canvas, data);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not export milestone card image.'));
    }, 'image/png');
  });
}

export function triggerPngDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareOrDownloadMilestoneCard(
  data: MilestoneCardData
): Promise<'shared' | 'downloaded'> {
  const blob = await exportMilestoneCardBlob(data);
  const filename = buildMilestoneFilename(data);
  const caption = buildMilestoneShareCaption(data);

  if (typeof File !== 'undefined' && typeof navigator !== 'undefined') {
    const file = new File([blob], filename, { type: 'image/png' });
    const navWithShare = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
      share?: (data: ShareData) => Promise<void>;
    };
    if (
      typeof navWithShare.share === 'function' &&
      (!navWithShare.canShare || navWithShare.canShare({ files: [file] }))
    ) {
      try {
        await navWithShare.share({
          files: [file],
          title: 'Foundry Training Milestone',
          text: caption,
        });
        return 'shared';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
      }
    }
  }

  triggerPngDownload(blob, filename);
  return 'downloaded';
}
