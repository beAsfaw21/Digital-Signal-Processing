/**
 * Core Digital Signal Processing algorithms for Chapter 9:
 * Discrete-Time Random Signals.
 *
 * Pure mathematical functions with zero UI dependencies.
 */

export interface StatsSummary {
  mean: number;
  variance: number; // Sample variance (N-1 denominator)
  popVariance: number; // Population variance (N denominator)
  stdDev: number;
  power: number; // Mean square E{x^2}
  rms: number;
  min: number;
  max: number;
}

export function computeStats(signal: readonly number[]): StatsSummary {
  const n = signal.length;
  if (n === 0) {
    return { mean: 0, variance: 0, popVariance: 0, stdDev: 0, power: 0, rms: 0, min: 0, max: 0 };
  }

  let sum = 0;
  let sumSq = 0;
  let min = signal[0];
  let max = signal[0];

  for (let i = 0; i < n; i++) {
    const v = signal[i];
    sum += v;
    sumSq += v * v;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  const mean = sum / n;
  let sumDiffSq = 0;
  for (let i = 0; i < n; i++) {
    const d = signal[i] - mean;
    sumDiffSq += d * d;
  }

  const popVariance = sumDiffSq / n;
  const variance = n > 1 ? sumDiffSq / (n - 1) : 0;
  const power = sumSq / n;

  return {
    mean,
    variance,
    popVariance,
    stdDev: Math.sqrt(variance),
    power,
    rms: Math.sqrt(power),
    min,
    max,
  };
}

/** Return the smallest power of 2 >= n. */
export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/**
 * In-place iterative Cooley-Tukey radix-2 FFT.
 * `re` and `im` must have identical power-of-two lengths.
 */
export function fftInPlace(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const uIdx = i + k;
        const vIdx = uIdx + half;
        const tRe = wRe * re[vIdx] - wIm * im[vIdx];
        const tIm = wRe * im[vIdx] + wIm * re[vIdx];

        re[vIdx] = re[uIdx] - tRe;
        im[vIdx] = im[uIdx] - tIm;
        re[uIdx] += tRe;
        im[uIdx] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

export type CorrelationNorm = 'biased' | 'unbiased' | 'normalized';

export interface CorrelationResult {
  lags: number[];
  values: number[];
  norm: CorrelationNorm;
}

/**
 * Sample autocorrelation Rxx[k] = E{x[n] x[n-k]} for k in [-maxLag, +maxLag].
 *
 * Conventions:
 * - 'biased': (1/N) * sum x[n]*x[n-k]  (always positive semi-definite)
 * - 'unbiased': (1/(N-|k|)) * sum x[n]*x[n-k]  (unbiased mean at each lag)
 * - 'normalized': Rxx[k] / Rxx[0]  (rho_xx[k] in [-1, 1])
 */
export function autocorrelation(
  signal: readonly number[],
  maxLag: number,
  norm: CorrelationNorm = 'biased'
): CorrelationResult {
  const n = signal.length;
  const safeMaxLag = Math.max(0, Math.min(Math.floor(maxLag), n - 1));
  const lags: number[] = [];
  const values: number[] = [];

  if (n === 0) return { lags, values, norm };

  let r0 = 0;
  for (let i = 0; i < n; i++) r0 += signal[i] * signal[i];
  const r0Biased = r0 / n;

  for (let k = -safeMaxLag; k <= safeMaxLag; k++) {
    const absK = Math.abs(k);
    let sum = 0;
    for (let i = absK; i < n; i++) {
      sum += signal[i] * signal[i - absK];
    }

    let val: number;
    if (norm === 'unbiased') {
      val = sum / Math.max(1, n - absK);
    } else if (norm === 'normalized') {
      val = r0 > 1e-12 ? sum / r0 : 0;
    } else {
      val = sum / n;
    }
    // Note: biased Rxx[0] = r0Biased
    if (k === 0 && norm === 'biased') val = r0Biased;

    lags.push(k);
    values.push(val);
  }

  return { lags, values, norm };
}

/** Single-lag autocorrelation product terms for animated step-by-step visualization. */
export function lagProductBreakdown(
  signal: readonly number[],
  lag: number
): { delayed: (number | null)[]; products: (number | null)[]; rxx: number; overlapCount: number } {
  const n = signal.length;
  const k = Math.round(lag);
  const delayed = new Array<number | null>(n).fill(null);
  const products = new Array<number | null>(n).fill(null);
  let sum = 0;
  let overlapCount = 0;

  for (let i = 0; i < n; i++) {
    const srcIdx = i - k;
    if (srcIdx >= 0 && srcIdx < n) {
      delayed[i] = signal[srcIdx];
      const prod = signal[i] * signal[srcIdx];
      products[i] = prod;
      sum += prod;
      overlapCount++;
    }
  }

  return {
    delayed,
    products,
    rxx: n > 0 ? sum / n : 0,
    overlapCount,
  };
}

export interface CrossCorrelationResult {
  lags: number[];
  values: number[];
  peakLag: number;
  peakValue: number;
}

/**
 * Cross-correlation Rxy[k] = (1/N) * sum y[n] * x[n-k]
 *
 * When y[n] = x[n - d] + w[n] (received signal delayed by d >= 0 samples relative
 * to transmitted reference x[n]), the maximum peak occurs at lag k = +d.
 */
export function crossCorrelation(
  tx: readonly number[],
  rx: readonly number[],
  maxLag: number,
  normalized = false
): CrossCorrelationResult {
  const n = Math.min(tx.length, rx.length);
  const safeMaxLag = Math.max(0, Math.min(Math.floor(maxLag), n - 1));
  const lags: number[] = [];
  const values: number[] = [];

  if (n === 0) {
    return { lags, values, peakLag: 0, peakValue: 0 };
  }

  let eTx = 0;
  let eRx = 0;
  for (let i = 0; i < n; i++) {
    eTx += tx[i] * tx[i];
    eRx += rx[i] * rx[i];
  }
  const denom = normalized ? Math.sqrt(Math.max(1e-12, eTx * eRx)) : n;

  let peakLag = -safeMaxLag;
  let peakValue = -Infinity;

  for (let k = -safeMaxLag; k <= safeMaxLag; k++) {
    let sum = 0;
    const nStart = Math.max(0, k);
    const nEnd = Math.min(n, n + k);
    for (let i = nStart; i < nEnd; i++) {
      sum += rx[i] * tx[i - k];
    }
    const val = sum / denom;
    lags.push(k);
    values.push(val);

    if (val > peakValue) {
      peakValue = val;
      peakLag = k;
    }
  }

  return { lags, values, peakLag, peakValue };
}

/** Delay a discrete signal by d >= 0 samples (zero-padded front). */
export function delaySignal(signal: readonly number[], delaySamples: number): number[] {
  const d = Math.max(0, Math.round(delaySamples));
  const out = new Array<number>(signal.length).fill(0);
  for (let i = d; i < signal.length; i++) {
    out[i] = signal[i - d];
  }
  return out;
}

export type WindowType = 'hann' | 'hamming' | 'blackman' | 'rectangular';

/** Compute a classic analysis window of length M. */
export function windowFunction(type: WindowType, m: number): number[] {
  if (m <= 1) return [1];
  const w = new Array<number>(m);
  const denom = m - 1;
  for (let n = 0; n < m; n++) {
    if (type === 'rectangular') {
      w[n] = 1;
    } else if (type === 'hamming') {
      w[n] = 0.54 - 0.46 * Math.cos((2 * Math.PI * n) / denom);
    } else if (type === 'blackman') {
      w[n] =
        0.42 -
        0.5 * Math.cos((2 * Math.PI * n) / denom) +
        0.08 * Math.cos((4 * Math.PI * n) / denom);
    } else {
      w[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / denom));
    }
  }
  return w;
}

/** Hann window of length M. */
export function hannWindow(m: number): number[] {
  return windowFunction('hann', m);
}

export interface WelchResult {
  frequencies: number[]; // Hz (0 .. fs/2)
  psd: number[]; // One-sided PSD (V^2/Hz)
  psdDb: number[]; // 10*log10(psd) (dB/Hz)
  avgPower: number; // Integral of PSD df
  segmentCount: number;
  nfft: number;
  segmentLength: number;
  overlapSamples: number;
  windowType: WindowType;
}

/**
 * Welch's method for one-sided Power Spectral Density estimation.
 * Uses a selectable window with configurable overlap and proper energy normalization
 * so that sum(psd) * df approximates the average signal power E{x^2}.
 */
export function welchPSD(
  signal: readonly number[],
  fs: number,
  requestedSegmentLength = 128,
  overlapFraction = 0.5,
  windowType: WindowType = 'hann'
): WelchResult {
  const n = signal.length;
  const safeFs = Math.max(1e-6, fs);
  if (n < 4) {
    return {
      frequencies: [0, safeFs / 2],
      psd: [0, 0],
      psdDb: [-100, -100],
      avgPower: 0,
      segmentCount: 0,
      nfft: 4,
      segmentLength: n,
      overlapSamples: 0,
      windowType,
    };
  }

  const segLen = Math.max(8, Math.min(n, Math.floor(requestedSegmentLength)));
  const safeOverlapFrac = Math.max(0, Math.min(0.85, overlapFraction));
  const overlapSamples = Math.min(segLen - 1, Math.floor(segLen * safeOverlapFrac));
  const nfft = nextPow2(segLen);
  const step = Math.max(1, segLen - overlapSamples);
  const win = windowFunction(windowType, segLen);

  let winEnergy = 0;
  for (let i = 0; i < segLen; i++) winEnergy += win[i] * win[i];
  const normScale = 1 / (safeFs * Math.max(1e-12, winEnergy));

  const halfBins = nfft / 2 + 1;
  const accum = new Float64Array(halfBins);
  const re = new Float64Array(nfft);
  const im = new Float64Array(nfft);

  let segmentCount = 0;
  for (let start = 0; start + segLen <= n; start += step) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < segLen; i++) {
      re[i] = signal[start + i] * win[i];
    }
    fftInPlace(re, im);

    for (let k = 0; k < halfBins; k++) {
      const magSq = re[k] * re[k] + im[k] * im[k];
      accum[k] += magSq * normScale;
    }
    segmentCount++;
  }

  if (segmentCount === 0) {
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < segLen; i++) re[i] = signal[i] * win[i];
    fftInPlace(re, im);
    for (let k = 0; k < halfBins; k++) {
      accum[k] += (re[k] * re[k] + im[k] * im[k]) * normScale;
    }
    segmentCount = 1;
  }

  const df = safeFs / nfft;
  const frequencies = new Array<number>(halfBins);
  const psd = new Array<number>(halfBins);
  const psdDb = new Array<number>(halfBins);
  let avgPower = 0;

  for (let k = 0; k < halfBins; k++) {
    let val = accum[k] / segmentCount;
    // Double interior bins for one-sided real PSD
    if (k > 0 && k < halfBins - 1) val *= 2;
    frequencies[k] = k * df;
    psd[k] = val;
    psdDb[k] = 10 * Math.log10(Math.max(1e-12, val));
    const trapWeight = k === 0 || k === halfBins - 1 ? 0.5 : 1;
    avgPower += val * df * trapWeight;
  }

  return {
    frequencies,
    psd,
    psdDb,
    avgPower,
    segmentCount,
    nfft,
    segmentLength: segLen,
    overlapSamples,
    windowType,
  };
}

/**
 * Theoretical one-sided PSD of white noise with variance sigma^2 sampled at fs:
 * S_xx(f) = 2 * sigma^2 / fs (for 0 < f < fs/2)
 */
export function theoreticalWhitePSD(frequencies: readonly number[], variance: number, fs: number): number[] {
  const safeFs = Math.max(1e-6, fs);
  const val = (2 * Math.max(0, variance)) / safeFs;
  return frequencies.map(() => val);
}

/**
 * Theoretical one-sided PSD of an AR(1) process x[n] = a*x[n-1] + w[n]
 * via Wiener-Khinchin: S_x(e^jw) = sigma_w^2 / (1 + a^2 - 2a cos(w))
 */
export function theoreticalAR1PSD(
  frequencies: readonly number[],
  a: number,
  innovationVariance: number,
  fs: number
): number[] {
  const safeFs = Math.max(1e-6, fs);
  const coeff = Math.max(-0.98, Math.min(0.98, a));
  const varW = Math.max(0, innovationVariance);
  return frequencies.map((f) => {
    const omega = (2 * Math.PI * f) / safeFs;
    const denom = 1 + coeff * coeff - 2 * coeff * Math.cos(omega);
    const twoSided = varW / Math.max(1e-8, denom);
    return (2 * twoSided) / safeFs;
  });
}

/**
 * Theoretical autocorrelation for AR(1):
 * Rxx[k] = (sigma_w^2 / (1 - a^2)) * a^|k|
 */
export function theoreticalAR1Rxx(lags: readonly number[], a: number, innovationVariance: number): number[] {
  const coeff = Math.max(-0.98, Math.min(0.98, a));
  const varX = Math.max(0, innovationVariance) / Math.max(1e-8, 1 - coeff * coeff);
  return lags.map((k) => varX * Math.pow(coeff, Math.abs(k)));
}

/**
 * Theoretical autocorrelation for A*sin(2*pi*f0*n/fs) + white noise (var = sigma_w^2)
 */
export function theoreticalSinusoidNoiseRxx(
  lags: readonly number[],
  amplitude: number,
  freqHz: number,
  fs: number,
  noiseVariance: number
): number[] {
  const omega = (2 * Math.PI * freqHz) / Math.max(1e-6, fs);
  const sigPower = 0.5 * amplitude * amplitude;
  return lags.map((k) => sigPower * Math.cos(omega * k) + (k === 0 ? Math.max(0, noiseVariance) : 0));
}

export interface FilterCoeffs {
  b: number[];
  a: number[];
  label: string;
}

/** Moving-average FIR filter of given order (length = order + 1). */
export function designMovingAverage(order: number): FilterCoeffs {
  const m = Math.max(1, Math.min(64, Math.round(order)));
  const len = m + 1;
  return {
    b: new Array<number>(len).fill(1 / len),
    a: [1],
    label: `Moving Average (M=${m})`,
  };
}

/**
 * Windowed-sinc FIR low-pass filter using a Hamming window.
 * DC gain normalized to 1.
 */
export function designWindowedSincLPF(order: number, cutoffHz: number, fs: number): FilterCoeffs {
  const safeFs = Math.max(1e-6, fs);
  const fc = Math.max(0.01 * safeFs, Math.min(0.47 * safeFs, cutoffHz));
  const m = Math.max(2, Math.min(64, Math.round(order)));
  const fcNorm = fc / safeFs; // cycles/sample in (0, 0.5)
  const b = new Array<number>(m + 1);
  let sum = 0;

  for (let n = 0; n <= m; n++) {
    const centered = n - m / 2;
    const sinc = Math.abs(centered) < 1e-12 ? 2 * fcNorm : Math.sin(2 * Math.PI * fcNorm * centered) / (Math.PI * centered);
    const hamming = 0.54 - 0.46 * Math.cos((2 * Math.PI * n) / m);
    const val = sinc * hamming;
    b[n] = val;
    sum += val;
  }

  for (let n = 0; n <= m; n++) {
    b[n] /= Math.max(1e-12, sum);
  }

  return {
    b,
    a: [1],
    label: `FIR Windowed-Sinc LPF (M=${m}, fc=${fc.toFixed(0)} Hz)`,
  };
}

/**
 * 2nd-order Butterworth IIR low-pass filter via bilinear transform.
 * Guaranteed stable for any 0 < fc < fs/2.
 */
export function designButterworthLPF(cutoffHz: number, fs: number): FilterCoeffs {
  const safeFs = Math.max(1e-6, fs);
  const fc = Math.max(0.01 * safeFs, Math.min(0.47 * safeFs, cutoffHz));
  const k = Math.tan((Math.PI * fc) / safeFs);
  const k2 = k * k;
  const sqrt2 = Math.SQRT2;
  const norm = 1 / (1 + sqrt2 * k + k2);

  return {
    b: [k2 * norm, 2 * k2 * norm, k2 * norm],
    a: [1, 2 * (k2 - 1) * norm, (1 - sqrt2 * k + k2) * norm],
    label: `2nd-Order Butterworth IIR (fc=${fc.toFixed(0)} Hz)`,
  };
}

/** Apply causal Direct Form I filter defined by coefficients (b, a). */
export function applyFilter(signal: readonly number[], coeffs: FilterCoeffs): number[] {
  const { b, a } = coeffs;
  const n = signal.length;
  const y = new Array<number>(n).fill(0);
  const a0 = a[0] || 1;

  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let j = 0; j < b.length; j++) {
      if (i - j >= 0) acc += b[j] * signal[i - j];
    }
    for (let j = 1; j < a.length; j++) {
      if (i - j >= 0) acc -= a[j] * y[i - j];
    }
    y[i] = acc / a0;
  }

  return y;
}

/**
 * Zero-phase forward-backward filter (approximates scipy.signal.filtfilt)
 * to eliminate phase shift when evaluating recovered communication signals.
 */
export function applyZeroPhaseFilter(signal: readonly number[], coeffs: FilterCoeffs): number[] {
  const fwd = applyFilter(signal, coeffs);
  const rev = fwd.slice().reverse();
  const revFiltered = applyFilter(rev, coeffs);
  return revFiltered.reverse();
}

/** Evaluate exact magnitude-squared response |H(e^jw)|^2 at given frequencies (Hz). */
export function filterMagSquaredResponse(
  coeffs: FilterCoeffs,
  frequencies: readonly number[],
  fs: number
): number[] {
  const safeFs = Math.max(1e-6, fs);
  const { b, a } = coeffs;
  return frequencies.map((f) => {
    const omega = (2 * Math.PI * f) / safeFs;
    let numRe = 0;
    let numIm = 0;
    for (let k = 0; k < b.length; k++) {
      numRe += b[k] * Math.cos(-omega * k);
      numIm += b[k] * Math.sin(-omega * k);
    }
    let denRe = 0;
    let denIm = 0;
    for (let k = 0; k < a.length; k++) {
      denRe += a[k] * Math.cos(-omega * k);
      denIm += a[k] * Math.sin(-omega * k);
    }
    const numMagSq = numRe * numRe + numIm * numIm;
    const denMagSq = Math.max(1e-12, denRe * denRe + denIm * denIm);
    return numMagSq / denMagSq;
  });
}

/** Signal-to-noise ratio in decibels: 10 * log10(P_signal / P_noise). */
export function computeSNRdb(cleanSignal: readonly number[], residualOrNoise: readonly number[]): number {
  const pSig = computeStats(cleanSignal).power;
  const pNoise = computeStats(residualOrNoise).power;
  if (pSig <= 1e-12) return -60;
  if (pNoise <= 1e-12) return 60;
  return 10 * Math.log10(pSig / pNoise);
}

export interface HistogramResult {
  centers: number[];
  density: number[]; // Normalized probability density (integral = 1)
  counts: number[];
  binWidth: number;
}

/** Compute probability density histogram for comparing with theoretical PDFs. */
export function computeHistogram(signal: readonly number[], numBins = 24): HistogramResult {
  const n = signal.length;
  if (n === 0) {
    return { centers: [], density: [], counts: [], binWidth: 1 };
  }
  const stats = computeStats(signal);
  const spread = Math.max(1e-6, stats.max - stats.min);
  const pad = spread * 0.04;
  const minVal = stats.min - pad;
  const maxVal = stats.max + pad;
  const bins = Math.max(4, Math.floor(numBins));
  const binWidth = (maxVal - minVal) / bins;

  const counts = new Array<number>(bins).fill(0);
  for (let i = 0; i < n; i++) {
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((signal[i] - minVal) / binWidth)));
    counts[idx]++;
  }

  const centers = new Array<number>(bins);
  const density = new Array<number>(bins);
  for (let b = 0; b < bins; b++) {
    centers[b] = minVal + (b + 0.5) * binWidth;
    density[b] = counts[b] / (n * binWidth);
  }

  return { centers, density, counts, binWidth };
}

/** Theoretical Gaussian PDF evaluated at x. */
export function gaussianPDF(x: number, mean: number, variance: number): number {
  const v = Math.max(1e-8, variance);
  return (1 / Math.sqrt(2 * Math.PI * v)) * Math.exp(-0.5 * ((x - mean) * (x - mean)) / v);
}

/** Theoretical Uniform PDF matching target mean and variance. */
export function uniformPDF(x: number, mean: number, variance: number): number {
  const halfWidth = Math.sqrt(3 * Math.max(1e-8, variance));
  if (x < mean - halfWidth || x > mean + halfWidth) return 0;
  return 1 / (2 * halfWidth);
}
