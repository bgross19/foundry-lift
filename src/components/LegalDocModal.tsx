import { ShieldCheck, X } from 'lucide-react';
import { COMPANY_LEGAL_NAME, COPYRIGHT_NOTICE, SUPPORT_EMAIL } from '../data/legal';

export type LegalDocKind = 'privacy' | 'terms' | 'support';

interface LegalDocModalProps {
  doc: LegalDocKind;
  onClose: () => void;
}

const TITLES: Record<LegalDocKind, string> = {
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
  support: 'Help & Support',
};

export function LegalDocModal({ doc, onClose }: LegalDocModalProps) {
  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">{TITLES[doc]}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-sm leading-relaxed text-[var(--text-secondary)]">
          {doc === 'privacy' && (
            <>
              <p className="text-xs text-[var(--text-muted)]">Effective Date: December 28, 2026 · {COMPANY_LEGAL_NAME}</p>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Your Training Data</h3>
                <p>Foundry stores your workout logs, exercise preferences, and scheduled plans locally on your device. If you sign in with a cloud account, data is synced securely via Supabase with row-level isolation so only your account can access your records.</p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Health &amp; Wearable Integrations</h3>
                <p>With your explicit permission, Foundry reads recovery metrics (such as sleep duration, resting heart rate, and HRV on supported platforms) and writes completed workouts to Apple Health or Android Health Connect. On Android Health Connect, Foundry requests only ExerciseSession and SleepSession access. Optional third-party integrations (Garmin Connect, Strava, Intervals.icu, Oura, WHOOP, Polar, Wahoo, Fitbit, COROS, and TempoHQ) are only active when you explicitly connect them.</p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Zero Data Selling &amp; Full Control</h3>
                <p>Your personal and health data is never sold, rented, or used for third-party advertising. You can export your data or permanently delete your account and all synced records anytime inside Settings.</p>
              </section>
            </>
          )}

          {doc === 'terms' && (
            <>
              <p className="text-xs text-[var(--text-muted)]">Effective Date: December 28, 2026 · {COMPANY_LEGAL_NAME}</p>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Training &amp; Medical Disclaimer</h3>
                <p>Foundry provides fitness tracking, adaptive strength progression suggestions, mobility flows, running/cycling workout builders, and optional clinician-shared exercise plans for informational purposes only. It is not medical advice. Consult a qualified physician or physical therapist before starting a new program, and stop any activity that causes sharp or worsening pain.</p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Assumption of Risk</h3>
                <p>Strength training, running, and cycling carry inherent risks of injury. When following outdoor running or cycling workouts, remain aware of traffic, weather, and terrain, and train within your physical limits.</p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Account &amp; Governing Law</h3>
                <p>You retain ownership of the training logs you create in Foundry. These Terms are governed by the laws of the State of Indiana, USA.</p>
              </section>
            </>
          )}

          {doc === 'support' && (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Contact Support</h3>
                <p>Questions, bug reports, or data requests? Email <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[var(--accent)] font-semibold underline">{SUPPORT_EMAIL}</a>. Responses are typically within 1–2 business days.</p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Garmin Connect &amp; Watch Sync</h3>
                <p>When Garmin Connect is linked with auto-sync enabled, Foundry automatically schedules your next 4 days of planned workouts to your Garmin Calendar without redundant pushes.</p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">Apple Health &amp; Health Connect</h3>
                <p>If recovery readiness or workout write-back stops updating, verify permissions inside iOS Health or Android Health Connect Settings, then reopen Foundry to refresh.</p>
              </section>
            </>
          )}

          <p className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
            {COPYRIGHT_NOTICE}
          </p>
        </div>

        <div className="px-5 py-3 border-t border-[var(--border-subtle)] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full h-10 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
