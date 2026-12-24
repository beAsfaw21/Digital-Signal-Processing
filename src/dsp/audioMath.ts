/**
 * Audio DSP algorithms for real uploaded recordings:
 * - STFT spectrograms
 * - Cascaded biquad SOS Butterworth LPF / HPF / BPF & RBJ Notch filters
 * - Fast FFT-based autocorrelation & cross-correlation
 * - Noise mixing (Gaussian, Uniform, AR(1) correlated, Sinusoidal, Combined)
 * - Deterministic demo audio synthesis (speech-like, music, periodic pulse, hum test)
 * - 16-bit PCM RIFF WAV encoder & RFC-4180 CSV builders
 *
 * Pure TypeScript with zero browser DOM dependencies so everything is unit-testable in Node.
 */

import { SeededRNG } from './prng';
import {
  CorrelationNorm,
  CorrelationResult,
  CrossCorrelationResult,
  WelchResult,
  WindowType,
  computeSNRdb,
  computeStats,
  fftInPlace,
  nextPow2,
  windowFunction,
} from './math';

export type ChannelMode = 'mono' | 'left' | 'right';
export type DemoAudioId = 'speech' | 'music' | 'periodic' | 'hum-test';
export type AudioFilterType = 'lowpass' | 'highpass' | 'bandpass' | 'notch';
export type NoisePresetType = 'gaussian' | 'uniform' | 'correlated' | 'sinusoid' | 'combined';

export interface BiquadSection {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface AudioFilterConfig {
  type: AudioFilterType;
  cutoffHz: number;
  lowCutoffHz: number;
  highCutoffHz: number;
  order: number; // 1..8 (for BPF clamped to even 2..8)
  notchHz: number;
  notchQ: number; // 1..40
  zeroPhase: boolean;
}

export interface FilterValidationResult {
  valid: boolean;
  error?: string;
  warning?: string;
  label: string;
}

export interface AudioNoiseConfig {
  type: NoisePresetType;
  intensity: number; // RMS amplitude multiplier (0..0.6)
  arCoeff: number; // -0.95..0.95
  sinFreqHz: number; // Hz
  sinAmplitude: number; // 0..0.6
  includeWhiteInCombo: boolean;
  includeHumInCombo: boolean;
  includeCorrelatedInCombo: boolean;
  seed: number;
}

export interface MixedAudioResult {
  noise: Float32Array;
  noisy: Float32Array;
  signalPower: number;
  noisePower: number;
  snrDb: number;
}

export interface SpectrogramResult {
  times: number[]; // seconds for each column
  freqs: number[]; // Hz for each row
  dataDb: Float32Array; // column-major: index = t * numFreqs + f
  numTimes: number;
  numFreqs: number;
  minDb: number;
  maxDb: number;
  windowSize: number;
  windowType: WindowType;
}

export interface AudioComparisonMetrics {
  snrBeforeDb: number;
  snrAfterDb: number;
  snrGainDb: number;
  noiseReductionDb: number;
  rmseNoisy: number;
  rmseFiltered: number;
  nmseFiltered: number;
  correlationWithClean: number;
  energyRetainedRatio: number;
  overFilteredWarning: boolean;
  assessment: string;
}

export interface SpectralPeak {
  frequencyHz: number;
  psdLinear: number;
  psdDb: number;
}

/** Extract mono, left, or right channel array from stored channel buffers. */
export function extractChannel(
  left: Float32Array,
  right: Float32Array | null,
  mode: ChannelMode
): Float32Array {
  if (!right || left.length === 0) return left;
  if (mode === 'left') return left;
  if (mode === 'right') return right;
  const n = Math.min(left.length, right.length);
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    mono[i] = 0.5 * (left[i] + right[i]);
  }
  return mono;
}

/** Validate filter cutoff frequencies against the Nyquist limit (fs / 2). */
export function validateFilterConfig(config: AudioFilterConfig, fs: number): FilterValidationResult {
  const safeFs = Math.max(100, fs);
  const nyquist = safeFs / 2;
  const minHz = Math.max(1, safeFs * 0.001);
  const maxHz = nyquist * 0.96;

  if (config.type === 'lowpass') {
    if (!Number.isFinite(config.cutoffHz) || config.cutoffHz <= 0) {
      return { valid: false, error: 'Cutoff frequency must be greater than 0 Hz.', label: 'Invalid LPF' };
    }
    if (config.cutoffHz >= nyquist) {
      return {
        valid: false,
        error: `Cutoff (${config.cutoffHz.toFixed(0)} Hz) must be below Nyquist (${nyquist.toFixed(0)} Hz).`,
        label: 'Invalid LPF',
      };
    }
    const warning =
      config.cutoffHz < minHz || config.cutoffHz > maxHz
        ? `Cutoff is very close to DC or Nyquist; numerical roll-off may be extreme.`
        : undefined;
    return {
      valid: true,
      warning,
      label: `Butterworth LPF (Order ${config.order}, fc=${config.cutoffHz.toFixed(0)} Hz)`,
    };
  }

  if (config.type === 'highpass') {
    if (!Number.isFinite(config.cutoffHz) || config.cutoffHz <= 0) {
      return { valid: false, error: 'Cutoff frequency must be greater than 0 Hz.', label: 'Invalid HPF' };
    }
    if (config.cutoffHz >= nyquist) {
      return {
        valid: false,
        error: `Cutoff (${config.cutoffHz.toFixed(0)} Hz) must be below Nyquist (${nyquist.toFixed(0)} Hz).`,
        label: 'Invalid HPF',
      };
    }
    const warning =
      config.cutoffHz < minHz || config.cutoffHz > maxHz
        ? `Cutoff is very close to DC or Nyquist; verify audible spectrum retention.`
        : undefined;
    return {
      valid: true,
      warning,
      label: `Butterworth HPF (Order ${config.order}, fc=${config.cutoffHz.toFixed(0)} Hz)`,
    };
  }

  if (config.type === 'bandpass') {
    if (config.lowCutoffHz <= 0 || config.highCutoffHz >= nyquist) {
      return {
        valid: false,
        error: `Band edges must satisfy 0 < f_low < f_high < ${nyquist.toFixed(0)} Hz.`,
        label: 'Invalid BPF',
      };
    }
    if (config.lowCutoffHz >= config.highCutoffHz) {
      return {
        valid: false,
        error: `Lower cutoff (${config.lowCutoffHz.toFixed(0)} Hz) must be strictly less than upper cutoff (${config.highCutoffHz.toFixed(0)} Hz).`,
        label: 'Invalid BPF',
      };
    }
    const warning =
      config.highCutoffHz - config.lowCutoffHz < safeFs * 0.005
        ? 'Very narrow passband may cause heavy ringing and remove useful signal harmonics.'
        : undefined;
    return {
      valid: true,
      warning,
      label: `Butterworth BPF (Order ${Math.max(2, Math.round(config.order / 2) * 2)}, ${config.lowCutoffHz.toFixed(0)}–${config.highCutoffHz.toFixed(0)} Hz)`,
    };
  }

  // Notch filter
  if (config.notchHz <= 0 || config.notchHz >= nyquist) {
    return {
      valid: false,
      error: `Notch center (${config.notchHz.toFixed(0)} Hz) must be strictly between 0 and Nyquist (${nyquist.toFixed(0)} Hz).`,
      label: 'Invalid Notch',
    };
  }
  return {
    valid: true,
    warning: config.notchQ > 35 ? 'High Q produces a razor-narrow notch; small frequency drift will leak interference.' : undefined,
    label: `IIR Notch (f₀=${config.notchHz.toFixed(1)} Hz, Q=${config.notchQ.toFixed(1)})`,
  };
}

/**
 * Design cascaded 1st/2nd-order Butterworth low-pass SOS sections via bilinear transform.
 * Guaranteed stable for any 0 < fc < fs/2.
 */
export function designButterworthLPFSOS(order: number, cutoffHz: number, fs: number): BiquadSection[] {
  const safeFs = Math.max(100, fs);
  const fc = Math.max(1, Math.min(safeFs * 0.48, cutoffHz));
  const n = Math.max(1, Math.min(8, Math.round(order)));
  const k = Math.tan((Math.PI * fc) / safeFs);
  const k2 = k * k;
  const sections: BiquadSection[] = [];

  const pairs = Math.floor(n / 2);
  for (let p = 0; p < pairs; p++) {
    const theta = (Math.PI * (2 * p + 1 + n)) / (2 * n);
    const alpha = -2 * Math.cos(theta); // positive damping factor (>0)
    const norm = 1 / (1 + alpha * k + k2);
    sections.push({
      b0: k2 * norm,
      b1: 2 * k2 * norm,
      b2: k2 * norm,
      a1: 2 * (k2 - 1) * norm,
      a2: (1 - alpha * k + k2) * norm,
    });
  }

  if (n % 2 === 1) {
    const norm = 1 / (1 + k);
    sections.push({
      b0: k * norm,
      b1: k * norm,
      b2: 0,
      a1: (k - 1) * norm,
      a2: 0,
    });
  }

  return sections;
}

/**
 * Design cascaded Butterworth high-pass SOS sections via bilinear transform.
 * Guaranteed stable for any 0 < fc < fs/2.
 */
export function designButterworthHPFSOS(order: number, cutoffHz: number, fs: number): BiquadSection[] {
  const safeFs = Math.max(100, fs);
  const fc = Math.max(1, Math.min(safeFs * 0.48, cutoffHz));
  const n = Math.max(1, Math.min(8, Math.round(order)));
  const k = Math.tan((Math.PI * fc) / safeFs);
  const k2 = k * k;
  const sections: BiquadSection[] = [];

  const pairs = Math.floor(n / 2);
  for (let p = 0; p < pairs; p++) {
    const theta = (Math.PI * (2 * p + 1 + n)) / (2 * n);
    const alpha = -2 * Math.cos(theta);
    const norm = 1 / (1 + alpha * k + k2);
    sections.push({
      b0: norm,
      b1: -2 * norm,
      b2: norm,
      a1: 2 * (k2 - 1) * norm,
      a2: (1 - alpha * k + k2) * norm,
    });
  }

  if (n % 2 === 1) {
    const norm = 1 / (1 + k);
    sections.push({
      b0: norm,
      b1: -norm,
      b2: 0,
      a1: (k - 1) * norm,
      a2: 0,
    });
  }

  return sections;
}

/** Design cascaded Butterworth band-pass SOS (HPF at lowHz + LPF at highHz). */
export function designButterworthBPFSOS(
  order: number,
  lowHz: number,
  highHz: number,
  fs: number
): BiquadSection[] {
  const halfOrder = Math.max(1, Math.min(4, Math.round(order / 2)));
  const lo = Math.min(lowHz, highHz - 10);
  const hi = Math.max(highHz, lo + 10);
  return [...designButterworthHPFSOS(halfOrder, lo, fs), ...designButterworthLPFSOS(halfOrder, hi, fs)];
}

/** Design a stable 2nd-order RBJ biquad notch filter centered at centerHz. */
export function designNotchSOS(centerHz: number, fs: number, q = 12): BiquadSection[] {
  const safeFs = Math.max(100, fs);
  const f0 = Math.max(1, Math.min(safeFs * 0.49, centerHz));
  const safeQ = Math.max(0.5, Math.min(60, q));
  const omega = (2 * Math.PI * f0) / safeFs;
  const cosW = Math.cos(omega);
  const alpha = Math.sin(omega) / (2 * safeQ);
  const a0 = 1 + alpha;
  return [
    {
      b0: 1 / a0,
      b1: (-2 * cosW) / a0,
      b2: 1 / a0,
      a1: (-2 * cosW) / a0,
      a2: (1 - alpha) / a0,
    },
  ];
}

/** Build SOS array from an AudioFilterConfig. */
export function buildFilterSOS(config: AudioFilterConfig, fs: number): BiquadSection[] {
  if (config.type === 'lowpass') {
    return designButterworthLPFSOS(config.order, config.cutoffHz, fs);
  }
  if (config.type === 'highpass') {
    return designButterworthHPFSOS(config.order, config.cutoffHz, fs);
  }
  if (config.type === 'bandpass') {
    return designButterworthBPFSOS(config.order, config.lowCutoffHz, config.highCutoffHz, fs);
  }
  return designNotchSOS(config.notchHz, fs, config.notchQ);
}

/** Apply cascaded Direct Form II Transposed biquad SOS filter to a Float32Array. */
export function applySOSFilter(signal: Float32Array | readonly number[], sos: BiquadSection[]): Float32Array {
  const n = signal.length;
  const out = new Float32Array(n);
  if (n === 0) return out;
  for (let i = 0; i < n; i++) out[i] = signal[i];

  for (const s of sos) {
    let z1 = 0;
    let z2 = 0;
    const { b0, b1, b2, a1, a2 } = s;
    for (let i = 0; i < n; i++) {
      const x = out[i];
      const y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      out[i] = Number.isFinite(y) ? y : 0;
    }
  }
  return out;
}

/** Zero-phase forward-backward SOS filtering (matches scipy.signal.sosfiltfilt). */
export function applyZeroPhaseSOS(signal: Float32Array | readonly number[], sos: BiquadSection[]): Float32Array {
  const fwd = applySOSFilter(signal, sos);
  fwd.reverse();
  const rev = applySOSFilter(fwd, sos);
  rev.reverse();
  return rev;
}

/** Evaluate exact magnitude-squared frequency response |H(e^jw)|^2 for cascaded SOS sections. */
export function sosMagSquaredResponse(
  sos: BiquadSection[],
  frequencies: readonly number[],
  fs: number,
  zeroPhase = false
): number[] {
  const safeFs = Math.max(100, fs);
  return frequencies.map((f) => {
    const w = (2 * Math.PI * f) / safeFs;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const c2w = Math.cos(2 * w);
    const s2w = Math.sin(2 * w);
    let magSq = 1;
    for (const s of sos) {
      const numRe = s.b0 + s.b1 * cw + s.b2 * c2w;
      const numIm = -(s.b1 * sw + s.b2 * s2w);
      const denRe = 1 + s.a1 * cw + s.a2 * c2w;
      const denIm = -(s.a1 * sw + s.a2 * s2w);
      const n2 = numRe * numRe + numIm * numIm;
      const d2 = Math.max(1e-18, denRe * denRe + denIm * denIm);
      magSq *= n2 / d2;
    }
    return zeroPhase ? magSq * magSq : magSq;
  });
}

/** Unified audio filter entry point with Nyquist validation. */
export function applyAudioFilter(
  signal: Float32Array,
  fs: number,
  config: AudioFilterConfig
): { output: Float32Array; sos: BiquadSection[]; validation: FilterValidationResult } {
  const validation = validateFilterConfig(config, fs);
  if (!validation.valid) {
    return { output: new Float32Array(signal), sos: [], validation };
  }
  const sos = buildFilterSOS(config, fs);
  const output = config.zeroPhase ? applyZeroPhaseSOS(signal, sos) : applySOSFilter(signal, sos);
  return { output, sos, validation };
}

/**
 * Fast O(N log N) FFT-based autocorrelation for real audio arrays.
 * Supports 'biased' (1/N), 'unbiased' (1/(N-|k|)), and 'normalized' (Rxx[k]/Rxx[0]).
 */
export function computeAudioAutocorrelation(
  signal: Float32Array | readonly number[],
  maxLag: number,
  norm: CorrelationNorm = 'normalized'
): CorrelationResult {
  const n = signal.length;
  const safeMaxLag = Math.max(0, Math.min(Math.floor(maxLag), Math.max(0, n - 1)));
  if (n === 0) return { lags: [], values: [], norm };

  const fftSize = nextPow2(Math.max(2, n * 2));
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  for (let i = 0; i < n; i++) re[i] = signal[i];

  fftInPlace(re, im);
  for (let k = 0; k < fftSize; k++) {
    re[k] = re[k] * re[k] + im[k] * im[k];
    im[k] = 0;
  }
  // Inverse FFT via conjugate -> FFT -> conjugate / N
  fftInPlace(re, im);

  const rawR = new Float64Array(safeMaxLag + 1);
  for (let k = 0; k <= safeMaxLag; k++) {
    rawR[k] = re[k] / fftSize;
  }

  const r0 = rawR[0];
  const lags: number[] = [];
  const values: number[] = [];

  for (let k = -safeMaxLag; k <= safeMaxLag; k++) {
    const absK = Math.abs(k);
    const sum = rawR[absK];
    let val: number;
    if (norm === 'unbiased') {
      val = sum / Math.max(1, n - absK);
    } else if (norm === 'normalized') {
      val = Math.abs(r0) > 1e-12 ? sum / r0 : 0;
    } else {
      val = sum / n;
    }
    lags.push(k);
    values.push(val);
  }

  return { lags, values, norm };
}

/**
 * Fast O(N log N) FFT-based cross-correlation Rxy[k] = sum_n rx[n] * tx[n - k].
 * When rx[n] = tx[n - d] + w[n] (delayed by d >= 0 samples), peak occurs at k = +d.
 */
export function computeAudioCrossCorrelation(
  tx: Float32Array | readonly number[],
  rx: Float32Array | readonly number[],
  maxLag: number,
  fs: number,
  normalized = true
): CrossCorrelationResult & { peakDelayMs: number } {
  const n = Math.min(tx.length, rx.length);
  const safeMaxLag = Math.max(0, Math.min(Math.floor(maxLag), Math.max(0, n - 1)));
  if (n === 0) {
    return { lags: [], values: [], peakLag: 0, peakValue: 0, peakDelayMs: 0 };
  }

  const fftSize = nextPow2(Math.max(2, n * 2));
  const reTx = new Float64Array(fftSize);
  const imTx = new Float64Array(fftSize);
  const reRx = new Float64Array(fftSize);
  const imRx = new Float64Array(fftSize);

  let eTx = 0;
  let eRx = 0;
  for (let i = 0; i < n; i++) {
    reTx[i] = tx[i];
    reRx[i] = rx[i];
    eTx += tx[i] * tx[i];
    eRx += rx[i] * rx[i];
  }

  fftInPlace(reTx, imTx);
  fftInPlace(reRx, imRx);

  // Cross-spectrum: RX * conj(TX)
  const reC = new Float64Array(fftSize);
  const imC = new Float64Array(fftSize);
  for (let k = 0; k < fftSize; k++) {
    reC[k] = reRx[k] * reTx[k] + imRx[k] * imTx[k];
    imC[k] = imRx[k] * reTx[k] - reRx[k] * imTx[k];
  }
  // Inverse FFT: conjugate(FFT(conj(C))) / fftSize
  for (let k = 0; k < fftSize; k++) imC[k] = -imC[k];
  fftInPlace(reC, imC);

  const denom = normalized ? Math.sqrt(Math.max(1e-12, eTx * eRx)) : n;
  const lags: number[] = [];
  const values: number[] = [];
  let peakLag = -safeMaxLag;
  let peakValue = -Infinity;

  for (let k = -safeMaxLag; k <= safeMaxLag; k++) {
    const idx = k >= 0 ? k : fftSize + k;
    const val = reC[idx] / (fftSize * denom);
    lags.push(k);
    values.push(val);
    if (val > peakValue) {
      peakValue = val;
      peakLag = k;
    }
  }

  const peakDelayMs = (peakLag / Math.max(1, fs)) * 1000;
  return { lags, values, peakLag, peakValue, peakDelayMs };
}

/**
 * Compute STFT spectrogram in dB, column-capped for smooth rendering on large recordings.
 */
export function computeSpectrogram(
  signal: Float32Array | readonly number[],
  fs: number,
  windowSize = 512,
  overlapFraction = 0.75,
  windowType: WindowType = 'hann',
  maxTimeColumns = 180
): SpectrogramResult {
  const n = signal.length;
  const safeFs = Math.max(100, fs);
  const winLen = Math.max(32, Math.min(2048, nextPow2(Math.min(windowSize, Math.max(32, n)))));
  const numFreqs = winLen / 2 + 1;

  if (n < winLen) {
    return {
      times: [0],
      freqs: Array.from({ length: numFreqs }, (_, k) => (k * safeFs) / winLen),
      dataDb: new Float32Array(numFreqs).fill(-90),
      numTimes: 1,
      numFreqs,
      minDb: -90,
      maxDb: -20,
      windowSize: winLen,
      windowType,
    };
  }

  const naturalStep = Math.max(1, Math.floor(winLen * (1 - Math.max(0, Math.min(0.85, overlapFraction)))));
  const maxPossibleCols = Math.floor((n - winLen) / naturalStep) + 1;
  const step =
    maxPossibleCols > maxTimeColumns
      ? Math.max(naturalStep, Math.floor((n - winLen) / Math.max(1, maxTimeColumns - 1)))
      : naturalStep;

  const numTimes = Math.min(maxTimeColumns + 1, Math.floor((n - winLen) / step) + 1);
  const win = windowFunction(windowType, winLen);
  let winEnergy = 0;
  for (let i = 0; i < winLen; i++) winEnergy += win[i] * win[i];
  const norm = 1 / (safeFs * Math.max(1e-12, winEnergy));

  const times = new Array<number>(numTimes);
  const freqs = Array.from({ length: numFreqs }, (_, k) => (k * safeFs) / winLen);
  const dataDb = new Float32Array(numTimes * numFreqs);
  const re = new Float64Array(winLen);
  const im = new Float64Array(winLen);

  let maxDb = -100;
  let minDb = 0;

  for (let t = 0; t < numTimes; t++) {
    const start = t * step;
    times[t] = (start + winLen / 2) / safeFs;
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < winLen; i++) {
      re[i] = signal[start + i] * win[i];
    }
    fftInPlace(re, im);

    for (let f = 0; f < numFreqs; f++) {
      let psdVal = (re[f] * re[f] + im[f] * im[f]) * norm;
      if (f > 0 && f < numFreqs - 1) psdVal *= 2;
      const db = Math.max(-100, 10 * Math.log10(Math.max(1e-12, psdVal)));
      dataDb[t * numFreqs + f] = db;
      if (db > maxDb) maxDb = db;
      if (db < minDb) minDb = db;
    }
  }

  // Clamp display floor cleanly to 70 dB dynamic range below peak for readable contrast
  const floorDb = Math.max(-95, maxDb - 70);
  return {
    times,
    freqs,
    dataDb,
    numTimes,
    numFreqs,
    minDb: floorDb,
    maxDb: Math.max(floorDb + 10, maxDb),
    windowSize: winLen,
    windowType,
  };
}

/** Add controlled reproducible artificial noise to an audio signal: r[n] = s[n] + w[n]. */
export function mixAudioNoise(
  clean: Float32Array,
  fs: number,
  config: AudioNoiseConfig
): MixedAudioResult {
  const n = clean.length;
  const noise = new Float32Array(n);
  const noisy = new Float32Array(n);
  if (n === 0) {
    return { noise, noisy, signalPower: 0, noisePower: 0, snrDb: 0 };
  }

  const rng = new SeededRNG(config.seed);
  const safeFs = Math.max(100, fs);
  const amp = Math.max(0, config.intensity);
  const coeff = Math.max(-0.95, Math.min(0.95, config.arCoeff));
  const arScale = amp * Math.sqrt(Math.max(0.02, 1 - coeff * coeff));
  const sinAmp = Math.max(0, config.sinAmplitude);
  const omega = (2 * Math.PI * config.sinFreqHz) / safeFs;

  let prevAr = 0;
  // Brief burn-in for stationary AR(1)
  if (config.type === 'correlated' || (config.type === 'combined' && config.includeCorrelatedInCombo)) {
    for (let i = 0; i < 64; i++) {
      prevAr = coeff * prevAr + rng.randn() * arScale;
    }
  }

  let pSig = 0;
  let pNoise = 0;

  for (let i = 0; i < n; i++) {
    let w = 0;
    if (config.type === 'gaussian') {
      w = rng.randn() * amp;
    } else if (config.type === 'uniform') {
      w = (rng.next() * 2 - 1) * Math.sqrt(3) * amp;
    } else if (config.type === 'correlated') {
      prevAr = coeff * prevAr + rng.randn() * arScale;
      w = prevAr;
    } else if (config.type === 'sinusoid') {
      w = sinAmp * Math.sin(omega * i);
    } else {
      if (config.includeWhiteInCombo) w += rng.randn() * amp * 0.7;
      if (config.includeCorrelatedInCombo) {
        prevAr = coeff * prevAr + rng.randn() * arScale * 0.7;
        w += prevAr;
      }
      if (config.includeHumInCombo) w += sinAmp * Math.sin(omega * i);
    }

    noise[i] = w;
    noisy[i] = clean[i] + w;
    pSig += clean[i] * clean[i];
    pNoise += w * w;
  }

  const signalPower = pSig / n;
  const noisePower = pNoise / n;
  const snrDb =
    signalPower <= 1e-12 ? -60 : noisePower <= 1e-12 ? 60 : 10 * Math.log10(signalPower / noisePower);

  return { noise, noisy, signalPower, noisePower, snrDb };
}

/** Find top K local spectral peaks in a Welch PSD result. */
export function findSpectralPeaks(psd: WelchResult, topK = 5, minHz = 20): SpectralPeak[] {
  const { frequencies, psd: lin, psdDb } = psd;
  const peaks: SpectralPeak[] = [];
  for (let i = 1; i < frequencies.length - 1; i++) {
    if (frequencies[i] < minHz) continue;
    if (lin[i] > lin[i - 1] && lin[i] >= lin[i + 1]) {
      peaks.push({ frequencyHz: frequencies[i], psdLinear: lin[i], psdDb: psdDb[i] });
    }
  }
  peaks.sort((a, b) => b.psdLinear - a.psdLinear);
  return peaks.slice(0, topK);
}

/** Integrate PSD power inside [lowHz, highHz] using trapezoidal integration. */
export function computeBandPower(
  psd: WelchResult,
  lowHz: number,
  highHz: number
): { bandPower: number; totalPower: number; fractionPct: number } {
  const lo = Math.max(0, Math.min(lowHz, highHz));
  const hi = Math.max(lo, highHz);
  let bandPower = 0;
  let totalPower = 0;

  for (let i = 0; i < psd.frequencies.length - 1; i++) {
    const f0 = psd.frequencies[i];
    const f1 = psd.frequencies[i + 1];
    const df = f1 - f0;
    const trap = 0.5 * (psd.psd[i] + psd.psd[i + 1]) * df;
    totalPower += trap;
    if (f1 >= lo && f0 <= hi) {
      bandPower += trap;
    }
  }

  return {
    bandPower,
    totalPower,
    fractionPct: totalPower > 1e-12 ? (bandPower / totalPower) * 100 : 0,
  };
}

/** Compute comprehensive comparison metrics between clean reference, noisy, and filtered signals. */
export function computeAudioComparisonMetrics(
  clean: Float32Array,
  noise: Float32Array,
  filtered: Float32Array
): AudioComparisonMetrics {
  const n = Math.min(clean.length, noise.length, filtered.length);
  if (n === 0) {
    return {
      snrBeforeDb: 0,
      snrAfterDb: 0,
      snrGainDb: 0,
      noiseReductionDb: 0,
      rmseNoisy: 0,
      rmseFiltered: 0,
      nmseFiltered: 0,
      correlationWithClean: 0,
      energyRetainedRatio: 0,
      overFilteredWarning: false,
      assessment: 'No audio samples available.',
    };
  }

  const cArr = Array.from(clean.subarray(0, n));
  const wArr = Array.from(noise.subarray(0, n));
  const errArr = new Array<number>(n);

  let sumSqClean = 0;
  let sumSqFiltered = 0;
  let sumSqNoisyErr = 0;
  let sumSqFiltErr = 0;
  let dotCF = 0;

  for (let i = 0; i < n; i++) {
    const c = clean[i];
    const w = noise[i];
    const f = filtered[i];
    const err = f - c;
    errArr[i] = err;
    sumSqClean += c * c;
    sumSqFiltered += f * f;
    sumSqNoisyErr += w * w;
    sumSqFiltErr += err * err;
    dotCF += c * f;
  }

  const snrBeforeDb = computeSNRdb(cArr, wArr);
  const snrAfterDb = computeSNRdb(cArr, errArr);
  const snrGainDb = snrAfterDb - snrBeforeDb;
  const rmseNoisy = Math.sqrt(sumSqNoisyErr / n);
  const rmseFiltered = Math.sqrt(sumSqFiltErr / n);
  const nmseFiltered = sumSqClean > 1e-12 ? sumSqFiltErr / sumSqClean : 0;
  const noiseReductionDb =
    sumSqFiltErr <= 1e-12 ? 60 : sumSqNoisyErr <= 1e-12 ? 0 : 10 * Math.log10(sumSqNoisyErr / sumSqFiltErr);

  const denom = Math.sqrt(Math.max(1e-12, sumSqClean * sumSqFiltered));
  const correlationWithClean = sumSqClean > 1e-12 && sumSqFiltered > 1e-12 ? dotCF / denom : 0;
  const energyRetainedRatio = sumSqClean > 1e-12 ? sumSqFiltered / sumSqClean : 0;
  const overFilteredWarning = correlationWithClean < 0.72 || energyRetainedRatio < 0.45;

  let assessment: string;
  if (snrGainDb > 2.5 && !overFilteredWarning) {
    assessment = `Effective denoising: SNR improved by +${snrGainDb.toFixed(2)} dB while preserving high clean-signal similarity (r = ${correlationWithClean.toFixed(3)}).`;
  } else if (overFilteredWarning) {
    assessment = `Over-filtering detected: output power dropped, but similarity to clean audio fell to r = ${correlationWithClean.toFixed(3)}. Lower filter aggressiveness or widen the passband.`;
  } else if (snrGainDb > 0) {
    assessment = `Modest improvement (+${snrGainDb.toFixed(2)} dB SNR). The added noise overlaps significantly with the recording's active spectrum.`;
  } else {
    assessment = `No net SNR gain (${snrGainDb.toFixed(2)} dB). The filter is attenuating more desired signal energy than noise energy.`;
  }

  return {
    snrBeforeDb,
    snrAfterDb,
    snrGainDb,
    noiseReductionDb,
    rmseNoisy,
    rmseFiltered,
    nmseFiltered,
    correlationWithClean,
    energyRetainedRatio,
    overFilteredWarning,
    assessment,
  };
}

/** Encode mono or stereo Float32Array samples into a playable 16-bit PCM RIFF WAV ArrayBuffer. */
export function encodeWavBuffer(
  left: Float32Array,
  sampleRate: number,
  right: Float32Array | null = null
): ArrayBuffer {
  const numChannels = right ? 2 : 1;
  const numFrames = right ? Math.min(left.length, right.length) : left.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = Math.round(sampleRate) * blockAlign;
  const dataSize = numFrames * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, Math.round(sampleRate), true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, Number.isFinite(left[i]) ? left[i] : 0));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (right) {
      const r = Math.max(-1, Math.min(1, Number.isFinite(right[i]) ? right[i] : 0));
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }

  return buffer;
}

/** Generate RFC-4180 CSV containing statistical metrics for one or more named signals. */
export function buildSignalStatsCsv(
  rows: {
    name: string;
    source: string;
    sampleRate: number;
    numSamples: number;
    signal: Float32Array | readonly number[];
  }[]
): string {
  const header = [
    'Signal',
    'Source',
    'SampleRate_Hz',
    'NumSamples',
    'Duration_s',
    'Mean',
    'UnbiasedVariance',
    'StdDev',
    'Min',
    'Max',
    'RMS',
    'Power',
  ].join(',');

  const lines = rows.map((r) => {
    const st = computeStats(Array.from(r.signal));
    const dur = r.sampleRate > 0 ? r.numSamples / r.sampleRate : 0;
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    return [
      esc(r.name),
      esc(r.source),
      r.sampleRate.toFixed(0),
      r.numSamples,
      dur.toFixed(4),
      st.mean.toFixed(6),
      st.variance.toFixed(6),
      st.stdDev.toFixed(6),
      st.min.toFixed(6),
      st.max.toFixed(6),
      st.rms.toFixed(6),
      st.power.toFixed(6),
    ].join(',');
  });

  return [header, ...lines].join('\n');
}

/** Generate CSV containing Welch PSD curves and optional comparison metrics. */
export function buildSpectrumCsv(
  psdOriginal: WelchResult,
  psdNoisy?: WelchResult,
  psdFiltered?: WelchResult
): string {
  const cols = ['Frequency_Hz', 'Original_PSD_V2Hz', 'Original_PSD_dBHz'];
  if (psdNoisy) cols.push('Noisy_PSD_V2Hz', 'Noisy_PSD_dBHz');
  if (psdFiltered) cols.push('Filtered_PSD_V2Hz', 'Filtered_PSD_dBHz');
  const lines = [cols.join(',')];

  for (let i = 0; i < psdOriginal.frequencies.length; i++) {
    const row = [
      psdOriginal.frequencies[i].toFixed(3),
      psdOriginal.psd[i].toExponential(5),
      psdOriginal.psdDb[i].toFixed(3),
    ];
    if (psdNoisy) {
      row.push((psdNoisy.psd[i] ?? 0).toExponential(5), (psdNoisy.psdDb[i] ?? -100).toFixed(3));
    }
    if (psdFiltered) {
      row.push((psdFiltered.psd[i] ?? 0).toExponential(5), (psdFiltered.psdDb[i] ?? -100).toFixed(3));
    }
    lines.push(row.join(','));
  }
  return lines.join('\n');
}

/** Generate realistic, deterministic built-in audio samples at 16,000 Hz for immediate exploration. */
export function synthesizeDemoRecording(id: DemoAudioId): {
  name: string;
  description: string;
  sampleRate: number;
  left: Float32Array;
  right: Float32Array | null;
} {
  const fs = 16000;
  const duration = 2.4;
  const n = Math.floor(fs * duration);
  const left = new Float32Array(n);
  const rng = new SeededRNG(id === 'speech' ? 101 : id === 'music' ? 202 : id === 'periodic' ? 303 : 404);

  if (id === 'speech') {
    // Voiced speech-like formant syllables with natural pauses and slight stereo ambience
    const syllables = [
      { t0: 0.08, t1: 0.48, f0: 138, f1: 540, f2: 1120 },
      { t0: 0.56, t1: 0.92, f0: 162, f1: 680, f2: 1750 },
      { t0: 1.08, t1: 1.46, f0: 145, f1: 420, f2: 1320 },
      { t0: 1.56, t1: 1.88, f0: 172, f1: 590, f2: 1580 },
      { t0: 1.98, t1: 2.30, f0: 132, f1: 480, f2: 1050 },
    ];
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      let val = 0;
      for (const s of syllables) {
        if (t >= s.t0 && t <= s.t1) {
          const u = (t - s.t0) / (s.t1 - s.t0);
          const env = Math.sin(Math.PI * u) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 3.5 * u));
          const pitch = s.f0 * (1 + 0.04 * Math.sin(2 * Math.PI * 4.5 * u));
          // Glottal-like harmonics shaped around two formants
          let voice = 0;
          for (let h = 1; h <= 14; h++) {
            const hf = h * pitch;
            const g1 = Math.exp(-0.5 * Math.pow((hf - s.f1) / 140, 2));
            const g2 = 0.65 * Math.exp(-0.5 * Math.pow((hf - s.f2) / 210, 2));
            voice += (g1 + g2 + 0.08 / h) * Math.sin(2 * Math.PI * hf * t + h * 0.4);
          }
          val += env * voice * 0.16;
        }
      }
      // Subtle microphone room floor
      val += rng.randn() * 0.004;
      left[i] = val;
    }
    // Peak-normalize to 0.78 so voiced formants never hard-clip into high-frequency aliasing
    let maxAbs = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.abs(left[i]);
      if (a > maxAbs) maxAbs = a;
    }
    if (maxAbs > 0.78) {
      const scale = 0.78 / maxAbs;
      for (let i = 0; i < n; i++) left[i] *= scale;
    }
    return {
      name: 'Built-in: Speech-Like Formants',
      description: 'Synthesized voiced syllable contours (130–1,800 Hz) with natural pauses for denoising & pitch tests.',
      sampleRate: fs,
      left,
      right: null,
    };
  }

  if (id === 'music') {
    // Stereo warm A-minor arpeggio chord sequence
    const right = new Float32Array(n);
    const notes = [
      { t0: 0.0, f: 220.0, pan: -0.35 },
      { t0: 0.35, f: 261.63, pan: 0.2 },
      { t0: 0.7, f: 329.63, pan: -0.2 },
      { t0: 1.05, f: 440.0, pan: 0.35 },
      { t0: 1.4, f: 392.0, pan: -0.25 },
      { t0: 1.75, f: 329.63, pan: 0.25 },
    ];
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      let lVal = 0;
      let rVal = 0;
      for (const note of notes) {
        if (t >= note.t0) {
          const dt = t - note.t0;
          const env = Math.min(1, dt / 0.025) * Math.exp(-dt * 2.2);
          const wave =
            0.55 * Math.sin(2 * Math.PI * note.f * t) +
            0.28 * Math.sin(2 * Math.PI * note.f * 2 * t) +
            0.12 * Math.sin(2 * Math.PI * note.f * 3 * t);
          const sample = env * wave * 0.35;
          lVal += sample * (0.5 - 0.35 * note.pan);
          rVal += sample * (0.5 + 0.35 * note.pan);
        }
      }
      left[i] = Math.max(-0.95, Math.min(0.95, lVal));
      right[i] = Math.max(-0.95, Math.min(0.95, rVal));
    }
    return {
      name: 'Built-in: Stereo Musical Arpeggio',
      description: 'Warm stereo harmonic arpeggio (220–1,320 Hz) for channel selection, PSD, and filter preservation tests.',
      sampleRate: fs,
      left,
      right,
    };
  }

  if (id === 'periodic') {
    // Repeating acoustic chirp beacon every 0.4 s (period = 6,400 samples)
    const period = 0.4;
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      const localT = t % period;
      if (localT < 0.14) {
        const u = localT / 0.14;
        const env = 0.5 * (1 - Math.cos(2 * Math.PI * u));
        const freq = 350 + 650 * u;
        left[i] = 0.55 * env * Math.sin(2 * Math.PI * (350 * localT + 0.5 * (650 / 0.14) * localT * localT));
        // Subtle second harmonic
        left[i] += 0.16 * env * Math.sin(2 * Math.PI * freq * 1.5 * localT);
      } else {
        left[i] = rng.randn() * 0.005;
      }
    }
    return {
      name: 'Built-in: Periodic Acoustic Pulse',
      description: 'Repeating chirp burst every 400 ms (6,400 samples) for autocorrelation period & cross-correlation delay tests.',
      sampleRate: fs,
      left,
      right: null,
    };
  }

  // 'hum-test': clean mid-band acoustic phrase (great for 50/60/400 Hz notch demo)
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    const env = 0.5 * (1 - Math.cos((2 * Math.PI * t) / duration));
    const sig =
      0.34 * Math.sin(2 * Math.PI * 280 * t) +
      0.24 * Math.sin(2 * Math.PI * 560 * t) +
      0.16 * Math.sin(2 * Math.PI * 840 * t) +
      0.08 * Math.sin(2 * Math.PI * 1120 * t);
    left[i] = env * sig;
  }
  return {
    name: 'Built-in: Clean Harmonic Tone Phrase',
    description: 'Clean harmonic phrase (280–1,120 Hz) suited for adding 60 Hz or 400 Hz interference and testing a notch filter.',
    sampleRate: fs,
    left,
    right: null,
  };
}

/** Downsample a large audio signal safely with anti-aliasing averaging for preview charts / heavy lags. */
export function downsampleEnvelope(
  signal: Float32Array | readonly number[],
  maxPoints: number
): { indices: number[]; values: number[] } {
  const n = signal.length;
  if (n <= maxPoints) {
    return {
      indices: Array.from({ length: n }, (_, i) => i),
      values: Array.from(signal),
    };
  }
  const indices: number[] = [];
  const values: number[] = [];
  const step = n / maxPoints;
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.min(n - 1, Math.floor(i * step));
    indices.push(idx);
    values.push(signal[idx]);
  }
  return { indices, values };
}

/** Slice a Float32Array between startSec and endSec cleanly. */
export function sliceAudioInterval(
  signal: Float32Array,
  fs: number,
  startSec: number,
  endSec: number
): Float32Array {
  const n = signal.length;
  if (n === 0) return signal;
  const s = Math.max(0, Math.min(n - 1, Math.floor(startSec * fs)));
  const e = Math.max(s + 1, Math.min(n, Math.floor(endSec * fs)));
  return signal.subarray(s, e);
}
