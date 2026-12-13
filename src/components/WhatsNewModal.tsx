import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Sparkles, X } from 'lucide-react';
import { LATEST_RELEASE, RELEASES } from '../data/releases';
import { useBackHandler } from '../lib/useBackHandler';

interface Props {
  onClose: () => void;
}

export function WhatsNewModal({ onClose }: Props) {
  useBackHandler(onClose);
  const [showEarlier, setShowEarlier] = useState(false);
  const earlierReleases = RELEASES.slice(1);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label={`What's new in version ${LATEST_RELEASE.version}`}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--accent)] text-white">
                  v{LATEST_RELEASE.version}
                </span>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {LATEST_RELEASE.date}
                </span>
              </div>
              <h2 className="text-base font-extrabold mt-0.5 truncate">
                {LATEST_RELEASE.title}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="h-8 w-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
            aria-label="Close update notes"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <ul className="space-y-2.5">
            {LATEST_RELEASE.highlights.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 rounded-xl bg-[var(--bg-surface)]/70 p-2.5 text-xs text-[var(--text-primary)] leading-relaxed"
              >
                <span className="h-5 w-5 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] flex items-center justify-center shrink-0 mt-0.5">
                  <Check className="h-3 w-3" />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {earlierReleases.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowEarlier((prev) => !prev)}
                className="w-full py-1.5 text-xs font-semibold text-[var(--text-secondary)] flex items-center justify-center gap-1"
              >
                <span>{showEarlier ? 'Hide earlier updates' : 'View earlier updates'}</span>
                {showEarlier ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showEarlier && (
                <div className="mt-2 space-y-3">
                  {earlierReleases.map((rel) => (
                    <div
                      key={rel.version}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-input)] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold">
                          v{rel.version} · {rel.title}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {rel.date}
                        </span>
                      </div>
                      <ul className="space-y-1 text-[11px] text-[var(--text-secondary)] list-disc pl-4">
                        {rel.highlights.map((h, i) => (
                          <li key={i}>{h}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[var(--border-subtle)] safe-bottom">
          <button
            onClick={onClose}
            className="w-full h-11 rounded-xl bg-[var(--accent)] text-white text-sm font-bold active:scale-[0.99]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
