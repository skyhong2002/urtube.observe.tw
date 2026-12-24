import type { User } from './users.js';
import type { MatchingDimensions } from './youtube/dimensions.js';
import type { YoutubeProcessingStatus } from './youtube/processing.js';
import {
  registryCrystalEligible,
  type RegistryMatchingCrystal,
} from './youtube/registry-crystal.js';
import type { YoutubeProgressImportRow, YoutubeScanEndReason } from './youtube/types.js';

export type GuidedOnboardingStep = 'setup' | 'processing' | 'consent' | 'complete';
export type GuidedScanStatus =
  | 'running'
  | 'history-paused'
  | 'signed-out'
  | 'empty'
  | 'retry'
  | null;

export interface GuidedOnboardingState {
  step: GuidedOnboardingStep;
  activeStep: number;
  provisional: boolean;
  processing: YoutubeProcessingStatus;
  dimensions: MatchingDimensions;
  scanStatus: GuidedScanStatus;
  // What the extension has reported so far; the setup page shows progress.
  // update: the whole history was read before, so this scan only adds to it.
  scan?: { videos: number | null; startedAt: string; update?: boolean; reason?: string | null } | null;
  // Watches already stored; the journey shows them as they arrive.
  received?: number;
}

export interface GuidedOnboardingInput {
  user: User;
  watchEvents: number;
  processing: YoutubeProcessingStatus;
  dimensions: MatchingDimensions;
  matchingCrystal: RegistryMatchingCrystal | null;
  latestScan: YoutubeProgressImportRow | null;
  // The whole history has been read once (youtubeHistoryCoverage).
  imported?: boolean;
  now?: number;
}

const RETRY_SCAN_REASONS: ReadonlySet<YoutubeScanEndReason> = new Set([
  'time-limit',
  'stalled',
  'segment-limit',
  'cancelled',
  'error',
  'no-receiver',
]);

// observedAt is when a scan began and never moves, so this measures age, not
// silence. A full scan may run for 60 minutes (chrome-extension/content.js).
const SCAN_ABANDONED_MS = 75 * 60_000;
export function scanAbandoned(scan: { completedAt: string | null; observedAt?: string }, now = Date.now()): boolean {
  return !scan.completedAt && Boolean(scan.observedAt) && now - Date.parse(scan.observedAt!) > SCAN_ABANDONED_MS;
}

function scanStatus(latest: YoutubeProgressImportRow | null, received: number, now?: number): GuidedScanStatus {
  if (!latest) return null;
  if (!latest.completedAt) return scanAbandoned(latest, now) ? 'retry' : 'running';
  if (latest.endReason === 'history-paused') return 'history-paused';
  if (latest.endReason === 'signed-out') return 'signed-out';
  if (latest.endReason === 'no-content') return 'empty';
  // Only extensions before 2026-09-05 sent this, for finished scans too.
  if (latest.endReason === 'end-of-history') return received ? null : 'empty';
  if (latest.endReason && RETRY_SCAN_REASONS.has(latest.endReason)) return 'retry';
  return null;
}

export function guidedOnboardingState(input: GuidedOnboardingInput): GuidedOnboardingState {
  const base = {
    provisional: input.processing.pending > 0,
    processing: input.processing,
    dimensions: input.dimensions,
    scanStatus: scanStatus(input.latestScan, input.watchEvents, input.now),
    received: input.watchEvents,
    // The scan's own start, as scanAbandoned uses; startedAt is when it was stored.
    scan: input.latestScan ? { videos: input.latestScan.videos, startedAt: input.latestScan.observedAt, update: input.imported ?? false,
      reason: scanAbandoned(input.latestScan, input.now) ? 'abandoned' : input.latestScan.endReason } : null,
  };
  // Existing sharing preferences alone do not prove completion of this step.
  if (input.user.onboardingCompletedAt) {
    return { ...base, step: 'complete', activeStep: 5 };
  }
  if (input.watchEvents === 0) {
    return { ...base, step: 'setup', activeStep: 2 };
  }
  if (!input.matchingCrystal || !registryCrystalEligible(input.matchingCrystal)) {
    return { ...base, step: 'processing', activeStep: 3 };
  }
  // Review the independent discovery and public profile settings.
  return { ...base, step: 'consent', activeStep: 4 };
}
