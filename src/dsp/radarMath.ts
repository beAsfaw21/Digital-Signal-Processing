/**
 * Pure TypeScript DSP helpers for Group 9 — Chapter 9:
 * - Stationary AR(1) generation with configurable transient discard
 * - Mean removal & non-negative lag autocorrelation helper
 * - Simple educational Radar Target Detection model:
 *     y[n] = sum_i A_i * x[n - n_i] + w[n]
 *   using cross-correlation R_xy[k] = E{x[n] y[n-k]} and R = c * tau / 2.
 *
 * Strictly scoped to Chapter 9 concepts (no Doppler, CFAR, SAR, or wavelets).
 */

import { computeStats, crossCorrelation, autocorrelation, type CorrelationResult } from './math';
import { SeededRNG } from './prng';

export const SPEED_OF_LIGHT = 3e8; // m/s

export type RadarPulseType = 'sinusoid' | 'hann-pulse';

export interface RadarTargetSpec {
  id: number;
  distanceM: number;
  amplitude: number;
}

export interface RadarParams {
  length: number; // Total observation window in samples
  fsHz: number; // Sampling frequency in Hz
  pulseType: RadarPulseType; // Simple educational transmitted pulse
  pulseSamples: number; // Pulse duration in samples
  pulseCycles: number; // Sinusoid cycles inside pulse (for 'sinusoid')
  noiseVariance: number; // Variance sigma_w^2 of zero-mean Gaussian white noise
  seed: number; // Fixed PRNG seed for reproducibility
  targets: RadarTargetSpec[]; // 1 or 2 targets
}

export interface RadarTargetTruth {
  id: number;
  requestedDistanceM: number;
  trueDelaySamples: number;
  trueDelaySec: number;
  trueDistanceM: number; // Quantized to sample grid: n0 * c / (2 * fs)
  amplitude: number;
}

export interface RadarTargetDetection {
  targetId: number;
  trueDelaySamples: number;
  trueDistanceM: number;
  estimatedDelaySamples: number;
  estimatedDelaySec: number;
  estimatedDistanceM: number;
  distanceErrorM: number;
  peakCorrelation: number;
  threshold: number;
  detected: boolean;
}

export interface RadarSimulationResult {
  timeSec: number[];
  timeUs: number[];
  samples: number[];
  tx: number[]; // Transmitted pulse x[n]
  reflected: number[]; // Clean sum of delayed echoes
  noise: number[]; // Additive white Gaussian noise w[n]
  rx: number[]; // Received signal y[n] = reflected + noise
  lags: number[]; // Non-negative lags k in [0, maxLag]
  lagDistancesM: number[]; // Equivalent range c * k / (2 * fs)
  correlation: number[]; // Cross-correlation R_xy[k]
  fullPeakLag: number;
  fullPeakValue: number;
  noiseFloorStd: number;
  detectionThreshold: number;
  rangeResolutionM: number;
  maxUnambiguousRangeM: number;
  signalPower: number;
  noisePower: number;
  snrDb: number;
  pulseEnergy: number;
  truth: RadarTargetTruth[];
  detections: RadarTargetDetection[];
}

export interface RadarNoiseSweepRow {
  level: 'Low Noise' | 'Medium Noise' | 'High Noise';
  noiseVariance: number;
  snrDb: number;
  peakLag: number;
  peakValue: number;
  threshold: number;
  estimatedDistanceM: number;
  trueDistanceM: number;
  distanceErrorM: number;
  detected: boolean;
  rx: number[];
  correlation: number[];
  lags: number[];
}

/** Round-trip range resolution per sample: delta_R = c / (2 * fs). */
export function rangeResolutionM(fsHz: number): number {
  const safeFs = Math.max(1, fsHz);
  return SPEED_OF_LIGHT / (2 * safeFs);
}

/** Convert one-way target distance (m) to integer round-trip delay in samples. */
export function rangeToDelaySamples(distanceM: number, fsHz: number): number {
  const safeFs = Math.max(1, fsHz);
  const tauSec = (2 * Math.max(0, distanceM)) / SPEED_OF_LIGHT;
  return Math.round(tauSec * safeFs);
}

/** Convert round-trip delay in samples to one-way target distance (m). */
export function delaySamplesToRange(delaySamples: number, fsHz: number): number {
  const safeFs = Math.max(1, fsHz);
  return (SPEED_OF_LIGHT * delaySamples) / (2 * safeFs);
}

/** Remove the sample mean (matches scipy.signal.welch detrend='constant'). */
export function subtractMean(signal: readonly number[]): number[] {
  if (signal.length === 0) return [];
  const { mean } = computeStats(signal);
  return signal.map((v) => v - mean);
}

/**
 * Generate a wide-sense stationary AR(1) random process:
 *   x[n] = a * x[n - 1] + w[n],   |a| < 1
 * Discards the initial `burnIn` transient samples (default 500, matching the
 * Group 9 Colab starter notebook).
 */
export function generateAR1Stationary(
  length: number,
  a: number,
  innovationVariance: number,
  seed: number,
  burnIn = 500
): number[] {
  const n = Math.max(1, Math.floor(length));
  const coeff = Math.max(-0.98, Math.min(0.98, a));
  const safeBurnIn = Math.max(0, Math.floor(burnIn));
  const rng = new SeededRNG(seed);

  let prev = 0;
  for (let i = 0; i < safeBurnIn; i++) {
    prev = coeff * prev + rng.normal(0, innovationVariance);
  }

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    prev = coeff * prev + rng.normal(0, innovationVariance);
    out[i] = prev;
  }
  return out;
}

/**
 * Compute mean-removed autocorrelation over non-negative lags 0..maxLag
 * using either the biased (1/N) or normalized (R[k]/R[0]) convention.
 */
export function computeNonNegativeAutocorr(
  signal: readonly number[],
  maxLag: number,
  norm: 'biased' | 'normalized' = 'biased'
): CorrelationResult {
  const zeroMean = subtractMean(signal);
  const full = autocorrelation(zeroMean, maxLag, norm);
  const lags: number[] = [];
  const values: number[] = [];
  for (let i = 0; i < full.lags.length; i++) {
    if (full.lags[i] >= 0) {
      lags.push(full.lags[i]);
      values.push(full.values[i]);
    }
  }
  return { lags, values, norm };
}

/**
 * Generate a simple, course-faithful transmitted radar pulse:
 * - 'sinusoid': Hann-windowed sinusoidal burst (finite energy, clean peak)
 * - 'hann-pulse': Simple smooth single-lobe Hann pulse
 */
export function generateRadarPulseSimple(
  length: number,
  pulseType: RadarPulseType = 'sinusoid',
  pulseSamples = 40,
  pulseCycles = 6
): number[] {
  const n = Math.max(32, Math.floor(length));
  const pLen = Math.max(8, Math.min(Math.floor(n * 0.25), Math.round(pulseSamples)));
  const out = new Array<number>(n).fill(0);

  for (let i = 0; i < pLen; i++) {
    const u = i / Math.max(1, pLen - 1);
    const env = 0.5 * (1 - Math.cos(2 * Math.PI * u));
    if (pulseType === 'hann-pulse') {
      out[i] = env;
    } else {
      out[i] = env * Math.sin(2 * Math.PI * pulseCycles * u);
    }
  }

  return out;
}

/** Simple median helper for robust baseline noise-floor estimation in correlation. */
function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? 0.5 * (sorted[mid - 1] + sorted[mid]) : sorted[mid];
}

/**
 * Simulate the educational Chapter 9 radar echo model:
 *   y[n] = sum_i A_i * x[n - n_i] + w[n]
 * and estimate target delay & range using cross-correlation R_xy[k].
 */
export function simulateRadarScenario(params: RadarParams): RadarSimulationResult {
  const n = Math.max(64, Math.floor(params.length));
  const fs = Math.max(1, params.fsHz);
  const pLen = Math.max(8, Math.min(Math.floor(n * 0.2), Math.round(params.pulseSamples)));

  const tx = generateRadarPulseSimple(n, params.pulseType, pLen, params.pulseCycles);
  const samples = Array.from({ length: n }, (_, i) => i);
  const timeSec = samples.map((i) => i / fs);
  const timeUs = timeSec.map((t) => t * 1e6);

  const reflected = new Array<number>(n).fill(0);
  const truth: RadarTargetTruth[] = [];
  const activeTargets = params.targets.slice(0, 2);

  for (const t of activeTargets) {
    const rawDelay = rangeToDelaySamples(t.distanceM, fs);
    const clampedDelay = Math.max(0, Math.min(n - pLen - 1, rawDelay));
    const amp = Math.max(0, t.amplitude);

    for (let i = clampedDelay; i < n; i++) {
      reflected[i] += amp * tx[i - clampedDelay];
    }

    truth.push({
      id: t.id,
      requestedDistanceM: t.distanceM,
      trueDelaySamples: clampedDelay,
      trueDelaySec: clampedDelay / fs,
      trueDistanceM: delaySamplesToRange(clampedDelay, fs),
      amplitude: amp,
    });
  }

  const rng = new SeededRNG(params.seed);
  const noise = new Array<number>(n);
  const rx = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const w = rng.normal(0, Math.max(0, params.noiseVariance));
    noise[i] = w;
    rx[i] = reflected[i] + w;
  }

  const maxLag = Math.max(16, n - pLen);
  const xcorrFull = crossCorrelation(tx, rx, maxLag, false);

  // Extract non-negative lags k >= 0 (causal echo arrival)
  const lags: number[] = [];
  const correlation: number[] = [];
  for (let i = 0; i < xcorrFull.lags.length; i++) {
    if (xcorrFull.lags[i] >= 0) {
      lags.push(xcorrFull.lags[i]);
      correlation.push(xcorrFull.values[i]);
    }
  }
  const lagDistancesM = lags.map((k) => delaySamplesToRange(k, fs));

  // Estimate baseline correlation std using MAD of |R_xy[k]| for an intuitive threshold
  const absVals = correlation.map((v) => Math.abs(v));
  const noiseFloorStd = Math.max(1e-9, median(absVals) / 0.6745);
  const detectionThreshold = 4.0 * noiseFloorStd;

  // Simple peak picking with exclusion window equal to pulse length (no CFAR)
  const foundPeaks: { lag: number; value: number }[] = [];
  const masked = correlation.slice();
  const excludeRadius = Math.max(4, Math.floor(pLen * 0.85));

  for (let p = 0; p < activeTargets.length; p++) {
    let bestIdx = 0;
    let bestVal = -Infinity;
    for (let i = 0; i < masked.length; i++) {
      if (masked[i] > bestVal) {
        bestVal = masked[i];
        bestIdx = i;
      }
    }
    foundPeaks.push({ lag: lags[bestIdx] ?? 0, value: Number.isFinite(bestVal) ? bestVal : 0 });

    const lo = Math.max(0, bestIdx - excludeRadius);
    const hi = Math.min(masked.length - 1, bestIdx + excludeRadius);
    for (let i = lo; i <= hi; i++) {
      masked[i] = -Infinity;
    }
  }

  // Match found peaks to true targets greedily by smallest lag distance for clear reporting
  const remainingPeaks = foundPeaks.slice();
  const detections: RadarTargetDetection[] = truth.map((tr) => {
    let bestMatchIdx = 0;
    let bestLagDist = Infinity;
    for (let i = 0; i < remainingPeaks.length; i++) {
      const dist = Math.abs(remainingPeaks[i].lag - tr.trueDelaySamples);
      if (dist < bestLagDist) {
        bestLagDist = dist;
        bestMatchIdx = i;
      }
    }
    const peak = remainingPeaks.splice(bestMatchIdx, 1)[0] ?? { lag: 0, value: 0 };
    const estDist = delaySamplesToRange(peak.lag, fs);
    const errorM = Math.abs(estDist - tr.trueDistanceM);
    const withinWindow = Math.abs(peak.lag - tr.trueDelaySamples) <= Math.max(3, Math.floor(pLen * 0.25));
    const aboveThreshold = peak.value >= detectionThreshold;

    return {
      targetId: tr.id,
      trueDelaySamples: tr.trueDelaySamples,
      trueDistanceM: tr.trueDistanceM,
      estimatedDelaySamples: peak.lag,
      estimatedDelaySec: peak.lag / fs,
      estimatedDistanceM: estDist,
      distanceErrorM: errorM,
      peakCorrelation: peak.value,
      threshold: detectionThreshold,
      detected: aboveThreshold && withinWindow,
    };
  });

  // Received SNR in dB using Chapter 9 equation: 10 * log10(P_signal / P_noise)
  const signalPower = computeStats(reflected).power;
  const noisePower = computeStats(noise).power;
  const snrDb =
    noisePower <= 1e-12 ? 60 : signalPower <= 1e-12 ? -60 : 10 * Math.log10(signalPower / noisePower);

  const pulseEnergy = tx.reduce((acc, v) => acc + v * v, 0);

  // Overall maximum correlation peak across non-negative lags
  let fullPeakLag = 0;
  let fullPeakValue = -Infinity;
  for (let i = 0; i < correlation.length; i++) {
    if (correlation[i] > fullPeakValue) {
      fullPeakValue = correlation[i];
      fullPeakLag = lags[i];
    }
  }

  return {
    timeSec,
    timeUs,
    samples,
    tx,
    reflected,
    noise,
    rx,
    lags,
    lagDistancesM,
    correlation,
    fullPeakLag,
    fullPeakValue: Number.isFinite(fullPeakValue) ? fullPeakValue : 0,
    noiseFloorStd,
    detectionThreshold,
    rangeResolutionM: rangeResolutionM(fs),
    maxUnambiguousRangeM: delaySamplesToRange(maxLag, fs),
    signalPower,
    noisePower,
    snrDb,
    pulseEnergy,
    truth,
    detections,
  };
}

/**
 * Automatic Low / Medium / High noise investigation for Target 1
 * keeping the transmitted pulse, target distance, and sampling rate fixed.
 */
export function runRadarNoiseSweep(
  baseParams: RadarParams,
  variances: [number, number, number] = [0.02, 0.25, 2.5]
): RadarNoiseSweepRow[] {
  const labels: ['Low Noise', 'Medium Noise', 'High Noise'] = [
    'Low Noise',
    'Medium Noise',
    'High Noise',
  ];

  const primaryTarget = baseParams.targets.slice(0, 1);

  return labels.map((level, idx) => {
    const noiseVariance = variances[idx];
    const sim = simulateRadarScenario({
      ...baseParams,
      targets: primaryTarget,
      noiseVariance,
    });
    const d = sim.detections[0];
    return {
      level,
      noiseVariance,
      snrDb: sim.snrDb,
      peakLag: d?.estimatedDelaySamples ?? sim.fullPeakLag,
      peakValue: d?.peakCorrelation ?? sim.fullPeakValue,
      threshold: sim.detectionThreshold,
      estimatedDistanceM: d?.estimatedDistanceM ?? 0,
      trueDistanceM: d?.trueDistanceM ?? 0,
      distanceErrorM: d?.distanceErrorM ?? 0,
      detected: d?.detected ?? false,
      rx: sim.rx,
      correlation: sim.correlation,
      lags: sim.lags,
    };
  });
}
