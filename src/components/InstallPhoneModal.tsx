import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Share,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { generateQrMatrix } from '../lib/qrSvg';
import { useBackHandler } from '../lib/useBackHandler';

const PWA_APP_URL = 'https://app.foundrylift.com/';

interface Props {
  canNativeInstall: boolean;
  onTriggerNativeInstall: () => Promise<boolean>;
  onClose: () => void;
}

export function InstallPhoneModal({
  canNativeInstall,
  onTriggerNativeInstall,
  onClose,
}: Props) {
  useBackHandler(onClose);
  const [copied, setCopied] = useState(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const qr = useMemo(() => generateQrMatrix(PWA_APP_URL), []);
  const quietZone = 2;
  const viewSize = qr.size + quietZone * 2;

  const handleCopy = () => {
    void navigator.clipboard?.writeText(PWA_APP_URL);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      data-no-ptr="true"
      role="dialog"
      aria-modal="true"
      aria-label="Get Foundry on Your Phone"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 safe-bottom shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold leading-tight">
                Get Foundry on Your Phone
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                Install the offline-first PWA directly — zero App Store markup required.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col sm:flex-row items-center gap-4">
          <div className="p-2.5 rounded-xl bg-white border border-slate-200 shrink-0 shadow-xs">
            <svg
              viewBox={`0 0 ${viewSize} ${viewSize}`}
              width="148"
              height="148"
              role="img"
              aria-label={`QR code for ${PWA_APP_URL}`}
              className="block"
            >
              <rect width={viewSize} height={viewSize} fill="#ffffff" />
              {qr.modules.map((row, r) =>
                row.map((dark, c) =>
                  dark ? (
                    <rect
                      key={`${r}-${c}`}
                      x={c + quietZone}
                      y={r + quietZone}
                      width="1"
                      height="1"
                      fill="#101828"
                    />
                  ) : null
                )
              )}
            </svg>
          </div>

          <div className="space-y-2.5 text-xs text-center sm:text-left">
            <div className="font-bold text-sm">Scan with your phone camera</div>
            <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
              Plan your runs &amp; lift blocks on your computer, then pin Foundry to your Home Screen
              so it opens fullscreen offline in any weight room.
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="h-9 px-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)] text-xs font-bold flex items-center gap-1.5"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--emerald)]" />
                    Copied Link!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[var(--accent)]" />
                    Copy {PWA_APP_URL.replace('https://', '').replace(/\/$/, '')}
                  </>
                )}
              </button>

              {canNativeInstall && (
                <button
                  type="button"
                  onClick={async () => {
                    const accepted = await onTriggerNativeInstall();
                    if (accepted) {
                      setInstallNotice('Foundry installed! Look for it on your apps dock.');
                    }
                  }}
                  className="h-9 px-3 rounded-xl bg-[var(--accent)] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" />
                  Install Desktop App
                </button>
              )}
            </div>
            {installNotice && (
              <p className="text-[11px] text-[var(--emerald)] font-semibold">{installNotice}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <Share className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>iPhone (Safari)</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-[var(--text-secondary)]">
              <li>Open <strong>app.foundrylift.com</strong> in Safari</li>
              <li>Tap the <strong>Share</strong> button at the bottom</li>
              <li>Choose <strong>Add to Home Screen</strong> &rarr; Add</li>
            </ol>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5 text-[var(--emerald)]" />
              <span>Android (Chrome)</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[11px] text-[var(--text-secondary)]">
              <li>Open <strong>app.foundrylift.com</strong> in Chrome</li>
              <li>Tap the <strong>&vellip; Menu</strong> in the top-right</li>
              <li>Tap <strong>Install app</strong> / Add to Home screen</li>
            </ol>
          </div>
        </div>

        <div className="rounded-xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/30 px-3 py-2 text-[11px] text-[var(--text-secondary)] flex items-start gap-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--emerald)] mt-0.5 shrink-0" />
          <span>
            Signed-in purchases &amp; training logs sync seamlessly across laptop and phone — buy once
            on the web and train anywhere.
          </span>
        </div>
      </div>
    </div>
  );
}
