import type { UserSettings, Workout } from '../types/workout';

const STORAGE_KEY = 'foundry_train_preview_draft_v1';

export interface TrainPreviewDraftState {
  dateStr: string;
  configSignature: string;
  selectedDayKey: string;
  variationSeed: number;
  loadedScheduledId: string | null;
  editedPreview: Workout | null;
}

/**
 * Produces a stable value-based signature for lineup-invalidating settings so
 * freshly deserialized `settings.equipment` references from cloud sync never
 * wipe local preview edits unless an actual toggle/profile/split changed.
 */
export function buildLineupConfigSignature(
  settings: Pick<
    UserSettings,
    'activeGymProfile' | 'activeSplit' | 'equipment' | 'defaultLineupMode'
  >
): string {
  const equip = Object.entries(settings.equipment ?? {})
    .filter(([, on]) => Boolean(on))
    .map(([k]) => k)
    .sort()
    .join(',');
  return `${settings.activeGymProfile}|${settings.activeSplit}|${
    settings.defaultLineupMode ?? 'shuffle'
  }|${equip}`;
}

export function loadTrainPreviewDraft(
  dateStr: string,
  configSignature: string
): TrainPreviewDraftState | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrainPreviewDraftState>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.dateStr !== dateStr ||
      parsed.configSignature !== configSignature ||
      typeof parsed.selectedDayKey !== 'string'
    ) {
      return null;
    }
    return {
      dateStr: parsed.dateStr,
      configSignature: parsed.configSignature,
      selectedDayKey: parsed.selectedDayKey,
      variationSeed:
        typeof parsed.variationSeed === 'number' && Number.isFinite(parsed.variationSeed)
          ? parsed.variationSeed
          : 0,
      loadedScheduledId:
        typeof parsed.loadedScheduledId === 'string' ? parsed.loadedScheduledId : null,
      editedPreview:
        parsed.editedPreview && Array.isArray(parsed.editedPreview.exercises)
          ? parsed.editedPreview
          : null,
    };
  } catch {
    return null;
  }
}

export function saveTrainPreviewDraft(draft: TrainPreviewDraftState): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function clearTrainPreviewDraft(): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage access failures
  }
}
