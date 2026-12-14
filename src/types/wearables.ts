export type CloudWearableProvider = 'polar' | 'oura' | 'whoop' | 'coros' | 'wahoo' | 'fitbit';
export type NativeHealthProvider = 'apple_health' | 'health_connect';
export type WearableProvider = CloudWearableProvider | NativeHealthProvider;

export interface WearableConnectionStatus {
  provider: CloudWearableProvider;
  configured: boolean;
  connected: boolean;
  externalUserId: string | null;
  connectedAt: string | null;
  lastSyncedAt: string | null;
}

export interface WearableRecoverySnapshot {
  provider: WearableProvider;
  recordedDate: string;
  readinessScore: number | null;
  sleepScore: number | null;
  sleepDurationMin: number | null;
  hrvMs: number | null;
  restingHr: number | null;
  strainScore: number | null;
  updatedAt?: string | null;
}

export type CloudWearableStatusMap = Record<CloudWearableProvider, WearableConnectionStatus>;

export interface AllWearableStatuses {
  statuses: CloudWearableStatusMap;
  latestRecovery: WearableRecoverySnapshot | null;
}

export const CLOUD_WEARABLE_PROVIDERS: CloudWearableProvider[] = [
  'polar',
  'oura',
  'whoop',
  'coros',
  'wahoo',
  'fitbit',
];

export const DEFAULT_CLOUD_WEARABLE_STATUSES: CloudWearableStatusMap = {
  polar: {
    provider: 'polar',
    configured: false,
    connected: false,
    externalUserId: null,
    connectedAt: null,
    lastSyncedAt: null,
  },
  oura: {
    provider: 'oura',
    configured: false,
    connected: false,
    externalUserId: null,
    connectedAt: null,
    lastSyncedAt: null,
  },
  whoop: {
    provider: 'whoop',
    configured: false,
    connected: false,
    externalUserId: null,
    connectedAt: null,
    lastSyncedAt: null,
  },
  coros: {
    provider: 'coros',
    configured: false,
    connected: false,
    externalUserId: null,
    connectedAt: null,
    lastSyncedAt: null,
  },
  wahoo: {
    provider: 'wahoo',
    configured: false,
    connected: false,
    externalUserId: null,
    connectedAt: null,
    lastSyncedAt: null,
  },
  fitbit: {
    provider: 'fitbit',
    configured: false,
    connected: false,
    externalUserId: null,
    connectedAt: null,
    lastSyncedAt: null,
  },
};

export const DEFAULT_ALL_WEARABLE_STATUSES: AllWearableStatuses = {
  statuses: DEFAULT_CLOUD_WEARABLE_STATUSES,
  latestRecovery: null,
};
