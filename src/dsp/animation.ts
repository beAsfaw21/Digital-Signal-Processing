export type PlaybackSpeed = 'slow' | 'normal' | 'fast';
export type ViewMode = 'static' | 'animation';

export const SPEED_MULTIPLIERS: Record<PlaybackSpeed, number> = {
  slow: 0.45,
  normal: 1.0,
  fast: 2.2,
};

export const AUDIO_PLAYBACK_RATES: Record<PlaybackSpeed, number> = {
  slow: 0.6,
  normal: 1.0,
  fast: 1.5,
};

export const SPEED_LABELS: Record<PlaybackSpeed, string> = {
  slow: 'Slow',
  normal: 'Normal',
  fast: 'Fast',
};

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export interface AdvanceResult {
  progress: number;
  completed: boolean;
}

/**
 * Advances normalized playback progress in [0, 1] by deltaSec scaled by speed.
 */
export function advanceProgress(
  current: number,
  deltaSec: number,
  durationSec: number,
  speed: PlaybackSpeed
): AdvanceResult {
  const safeDuration = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 1);
  const safeDelta = Math.max(0, Number.isFinite(deltaSec) ? deltaSec : 0);
  const rate = SPEED_MULTIPLIERS[speed] ?? 1;
  const next = clamp01(current + (safeDelta * rate) / safeDuration);
  return {
    progress: next,
    completed: next >= 1,
  };
}

/**
 * Converts normalized progress [0, 1] to an integer item count in [minCount, total].
 */
export function progressToCount(progress: number, total: number, minCount = 1): number {
  const safeTotal = Math.max(0, Math.floor(total));
  if (safeTotal === 0) return 0;
  const safeMin = Math.min(safeTotal, Math.max(1, Math.floor(minCount)));
  const p = clamp01(progress);
  const count = Math.round(safeMin + p * (safeTotal - safeMin));
  return Math.max(safeMin, Math.min(safeTotal, count));
}

/**
 * Returns the prefix slice of a numeric array without mutating the source.
 */
export function slicePrefix<T>(items: readonly T[], count: number): T[] {
  const safeCount = Math.max(0, Math.min(items.length, Math.floor(count)));
  return items.slice(0, safeCount);
}

/**
 * Maps normalized progress [0, 1] smoothly on a logarithmic scale from minN to maxN,
 * snapping cleanly to maxN at completion so histograms animate 100 -> 1,000 -> 10,000 smoothly.
 */
export function computeHistogramSampleCount(
  progress: number,
  maxN = 10000,
  minN = 100
): number {
  const lo = Math.max(2, Math.floor(minN));
  const hi = Math.max(lo, Math.floor(maxN));
  const p = clamp01(progress);
  if (p <= 0) return lo;
  if (p >= 1) return hi;
  const logMin = Math.log10(lo);
  const logMax = Math.log10(hi);
  const val = Math.pow(10, logMin + p * (logMax - logMin));
  return Math.max(lo, Math.min(hi, Math.round(val)));
}

/**
 * Computes stable padded [min, max] bounds across one or more full-data arrays
 * so chart axes never jitter or rescale during progressive animation.
 */
export function computePaddedBounds(
  arrays: ReadonlyArray<ReadonlyArray<number>>,
  options?: { padTop?: number; padBottom?: number; includeZero?: boolean; minSpan?: number }
): [number, number] {
  const padTop = options?.padTop ?? 0.12;
  const padBottom = options?.padBottom ?? 0.1;
  const includeZero = options?.includeZero ?? false;
  const minSpan = options?.minSpan ?? 1e-6;

  let minVal = Infinity;
  let maxVal = -Infinity;

  for (const arr of arrays) {
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (!Number.isFinite(v)) continue;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  }

  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    return [-1, 1];
  }

  if (includeZero) {
    if (minVal > 0) minVal = 0;
    if (maxVal < 0) maxVal = 0;
  }

  let span = maxVal - minVal;
  if (span < minSpan) {
    const center = (minVal + maxVal) / 2;
    return [center - Math.max(0.5, minSpan), center + Math.max(0.5, minSpan)];
  }

  const lower = includeZero && minVal === 0 ? 0 : minVal - span * padBottom;
  const upper = maxVal + span * padTop;
  return [lower, upper];
}

/**
 * Finds an index range [start, end) covering a sorted X array within [minX, maxX],
 * expanded by 1 sample on each side so line segments cross zoom boundaries smoothly.
 */
export function visibleWindowIndices(
  x: readonly number[],
  minX: number,
  maxX: number
): [number, number] {
  const n = x.length;
  if (n === 0) return [0, 0];

  // Binary search for first element >= minX
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (x[mid] < minX) lo = mid + 1;
    else hi = mid;
  }
  const start = Math.max(0, lo - 1);

  // Binary search for first element > maxX
  lo = start;
  hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (x[mid] <= maxX) lo = mid + 1;
    else hi = mid;
  }
  const end = Math.min(n, lo + 1);

  return [start, Math.max(start, end)];
}
