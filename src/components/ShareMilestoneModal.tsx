import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, RefreshCw, Share2, X } from 'lucide-react';
import {
  buildMilestoneFilename,
  buildMilestoneShareCaption,
  exportMilestoneCardBlob,
  renderMilestoneCardToCanvas,
  shareOrDownloadMilestoneCard,
  triggerPngDownload,
  type MilestoneCardData,
  type MilestoneCardTheme,
} from '../lib/shareCard';
import { useBackHandler } from '../lib/useBackHandler';

interface Props {
  data: MilestoneCardData;
  onCycleComparison?: () => void;
  onClose: () => void;
}

const THEME_OPTIONS: Array<{ id: MilestoneCardTheme; label: string }> = [
  { id: 'dark', label: 'Dark' },
  { id: 'ember', label: 'Ember' },
  { id: 'light', label: 'Light' },
];

export function ShareMilestoneModal({
  data,
  onCycleComparison,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [theme, setTheme] = useState<MilestoneCardTheme>('dark');
  const [busyAction, setBusyAction] = useState<'share' | 'download' | null>(null);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const cardData = useMemo<MilestoneCardData>(
    () => ({ ...data, theme }),
    [data, theme]
  );
  const caption = useMemo(
    () => buildMilestoneShareCaption(cardData),
    [cardData]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!canvasRef.current) return;
    renderMilestoneCardToCanvas(canvasRef.current, cardData);
  }, [cardData]);

  const handleShare = async () => {
    setBusyAction('share');
    setStatusNotice(null);
    try {
      const mode = await shareOrDownloadMilestoneCard(cardData);
      setStatusNotice(
        mode === 'shared'
          ? 'Shared milestone card!'
          : 'Downloaded PNG card — ready to drop on Instagram, Strava, or X.'
      );
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setStatusNotice('Could not open native share sheet; try Download PNG below.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload = async () => {
    setBusyAction('download');
    setStatusNotice(null);
    try {
      const blob = await exportMilestoneCardBlob(cardData);
      triggerPngDownload(blob, buildMilestoneFilename(cardData));
      setStatusNotice('Saved PNG to Downloads.');
    } catch {
      setStatusNotice('Unable to generate PNG image.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      setCopiedCaption(true);
      window.setTimeout(() => setCopiedCaption(false), 2500);
    } catch {
      setStatusNotice('Select & copy the caption manually.');
    }
  };

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label="Share Training Milestone"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold leading-tight">Share Milestone Card</h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              1080×1350 PNG · Instagram Stories, Strava &amp; X ready
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="h-8 w-8 rounded-lg bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 text-xs">
          {/* Card Theme & Comparison Switcher */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded-xl bg-[var(--bg-surface)] p-1 border border-[var(--border-subtle)] gap-1">
              {THEME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    theme === t.id
                      ? 'bg-[var(--bg-card)] text-[var(--accent)] shadow-xs'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {onCycleComparison && (
              <button
                type="button"
                onClick={onCycleComparison}
                className="h-8 px-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
              >
                <RefreshCw className="h-3 w-3 text-[var(--accent)]" />
                Cycle comparison
              </button>
            )}
          </div>

          {/* Live Canvas Preview */}
          <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center p-2">
            <canvas
              ref={canvasRef}
              className="w-full max-w-[290px] aspect-[4/5] rounded-xl shadow-md block"
            />
          </div>

          {statusNotice && (
            <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/30 px-3 py-2 text-[11px] font-semibold text-[var(--emerald)]">
              {statusNotice}
            </div>
          )}

          {/* Shareable Caption */}
          <div className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Caption
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCaption()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent)] hover:underline"
              >
                {copiedCaption ? (
                  <>
                    <Check className="h-3 w-3" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy Caption
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              {caption}
            </p>
          </div>
        </div>

        <div className="px-4 py-3.5 border-t border-[var(--border-subtle)] flex items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownload()}
            className="h-10 px-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-primary)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download PNG
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShare()}
            className="flex-1 h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Share2 className="h-3.5 w-3.5" />
            {busyAction === 'share' ? 'Preparing...' : 'Share Card'}
          </button>
        </div>
      </div>
    </div>
  );
}
