/**
 * Pure DSP helpers for Experiment 5B: Video-Related Signal Analysis.
 *
 * Strictly scoped to Chapter 9: Discrete-Time Random Signals.
 * Extracts and analyzes average frame brightness (luminance) as a 1D
 * discrete-time sequence b[n]:
 *   - Mean and unbiased sample variance (ddof = 1)
 *   - Additive zero-mean Gaussian measurement noise
 *   - Signal-to-noise ratio (SNR, dB)
 *   - Biased and normalized autocorrelation R_b[k], rho_b[k] vs frame lag k
 *
 * NO computer vision, object recognition, optical flow, or deep learning.
 */

import { autocorrelation, computeSNRdb, computeStats, type CorrelationNorm } from './math';
import { generateGaussianWhite } from './prng';

export type SyntheticVideoPreset = 'lamp-flicker' | 'slow-drift' | 'steady-scene';

export interface BrightnessAnalysisResult {
  frames: number[];
  cleanBrightness: number[];
  noise: number[];
  noisyBrightness: number[];
  cleanStats: { mean: number; variance: number; stdDev: number };
  noisyStats: { mean: number; variance: number; stdDev: number };
  noiseStats: { mean: number; variance: number; stdDev: number };
  snrDb: number;
  lags: number[];
  cleanAutocorr: number[];
  noisyAutocorr: number[];
  zeroLagClean: number;
  zeroLagNoisy: number;
  lag1Clean: number;
  lag1Noisy: number;
  norm: CorrelationNorm;
}

/**
 * Compute mean frame luminance (0–255 scale) from RGBA pixel buffer using
 * standard perceptual luminance weights: Y = 0.299R + 0.587G + 0.114B.
 * Throws explicitly on empty or malformed pixel data instead of returning 0.
 */
export function computeFrameLuminance(rgba: Uint8ClampedArray | readonly number[]): number {
  if (!rgba || rgba.length < 4 || rgba.length % 4 !== 0) {
    throw new Error('Invalid RGBA pixel buffer: expected a non-empty multiple of 4 values.');
  }
  const pixelCount = rgba.length / 4;
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  }
  const meanY = sum / pixelCount;
  if (!Number.isFinite(meanY)) {
    throw new Error('Frame luminance calculation produced a non-finite value.');
  }
  return meanY;
}

/**
 * Generate a deterministic synthetic frame-brightness sequence (0–255 scale)
 * so students can explore Chapter 9 temporal brightness statistics immediately
 * without uploading a video file.
 */
export function generateSyntheticBrightness(
  preset: SyntheticVideoPreset,
  frameCount = 120,
  seed = 9
): number[] {
  const n = Math.floor(frameCount);
  if (!Number.isFinite(n) || n < 16) {
    throw new Error('Frame count must be at least 16 frames.');
  }

  // Subtle intrinsic camera sensor fluctuation for realism
  const baseRipple = generateGaussianWhite(n, 0.35, seed + 701, 0);
  const out = new Array<number>(n);

  for (let i = 0; i < n; i++) {
    let val = 128;
    if (preset === 'lamp-flicker') {
      // Periodic 20-frame room lighting oscillation + slow breathing modulation
      val = 126 + 22 * Math.sin((2 * Math.PI * i) / 20) + 9 * Math.cos((2 * Math.PI * i) / 50);
    } else if (preset === 'slow-drift') {
      // Smoothly drifting brightness representing gradual cloud/daylight shift
      val = 105 + 48 * (0.5 - 0.5 * Math.cos((Math.PI * i) / (n - 1))) + 7 * Math.sin((2 * Math.PI * i) / 30);
    } else {
      // Nearly constant brightness scene with very small natural fluctuation
      val = 132 + 2.5 * Math.sin((2 * Math.PI * i) / 40);
    }
    const clamped = Math.max(0, Math.min(255, val + baseRipple[i]));
    out[i] = clamped;
  }

  return out;
}

/**
 * Subtract sample mean from a sequence so autocorrelation focuses on temporal
 * fluctuation around the average brightness level.
 */
function centerSequence(seq: readonly number[]): { centered: number[]; mean: number } {
  let sum = 0;
  for (let i = 0; i < seq.length; i++) sum += seq[i];
  const mean = sum / seq.length;
  return {
    centered: seq.map((v) => v - mean),
    mean,
  };
}

/**
 * Analyze a 1D brightness sequence b[n]:
 * - Validates length (>= 16) and finite values (never silently zero-fills).
 * - Adds zero-mean Gaussian measurement noise with variance `noiseVariance`.
 * - Computes sample mean, unbiased variance (ddof = 1), std dev, and SNR (dB).
 * - Computes non-negative lag autocorrelation of the mean-removed brightness
 *   sequence using either 'normalized' (rho[k] = R[k]/R[0]) or 'biased' (1/N).
 */
export function analyzeBrightnessSequence(
  cleanInput: readonly number[],
  noiseVariance: number,
  maxLag: number,
  seed: number,
  norm: 'normalized' | 'biased' = 'normalized'
): BrightnessAnalysisResult {
  if (!Array.isArray(cleanInput) || cleanInput.length < 16) {
    throw new Error('Brightness sequence must contain at least 16 frames for autocorrelation analysis.');
  }
  for (let i = 0; i < cleanInput.length; i++) {
    if (!Number.isFinite(cleanInput[i])) {
      throw new Error(`Invalid non-finite brightness value at frame ${i}.`);
    }
  }

  const n = cleanInput.length;
  const safeNoiseVar = Math.max(0, Number.isFinite(noiseVariance) ? noiseVariance : 0);
  const safeMaxLag = Math.max(1, Math.min(Math.floor(maxLag), n - 2));

  const cleanBrightness = cleanInput.slice();
  const noise = safeNoiseVar > 0 ? generateGaussianWhite(n, safeNoiseVar, seed, 0) : new Array<number>(n).fill(0);
  const noisyBrightness = cleanBrightness.map((v, i) => v + noise[i]);

  const cleanRawStats = computeStats(cleanBrightness);
  const noisyRawStats = computeStats(noisyBrightness);
  const noiseRawStats = computeStats(noise);

  // Use AC (mean-removed) signal power for meaningful brightness SNR
  const cleanCentered = centerSequence(cleanBrightness).centered;
  const noisyCentered = centerSequence(noisyBrightness).centered;

  const snrDb = safeNoiseVar <= 1e-12 ? 60 : computeSNRdb(cleanCentered, noise);

  const acCleanFull = autocorrelation(cleanCentered, safeMaxLag, norm);
  const acNoisyFull = autocorrelation(noisyCentered, safeMaxLag, norm);

  // Extract non-negative lags k = 0 .. safeMaxLag
  const zeroIdx = safeMaxLag;
  const lags = acCleanFull.lags.slice(zeroIdx);
  const cleanAutocorr = acCleanFull.values.slice(zeroIdx);
  const noisyAutocorr = acNoisyFull.values.slice(zeroIdx);

  return {
    frames: Array.from({ length: n }, (_, i) => i),
    cleanBrightness,
    noise,
    noisyBrightness,
    cleanStats: {
      mean: cleanRawStats.mean,
      variance: cleanRawStats.variance,
      stdDev: cleanRawStats.stdDev,
    },
    noisyStats: {
      mean: noisyRawStats.mean,
      variance: noisyRawStats.variance,
      stdDev: noisyRawStats.stdDev,
    },
    noiseStats: {
      mean: noiseRawStats.mean,
      variance: noiseRawStats.variance,
      stdDev: noiseRawStats.stdDev,
    },
    snrDb,
    lags,
    cleanAutocorr,
    noisyAutocorr,
    zeroLagClean: cleanAutocorr[0] ?? 0,
    zeroLagNoisy: noisyAutocorr[0] ?? 0,
    lag1Clean: cleanAutocorr[1] ?? 0,
    lag1Noisy: noisyAutocorr[1] ?? 0,
    norm,
  };
}
