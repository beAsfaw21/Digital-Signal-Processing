/**
 * Reproducible seeded pseudorandom number generator (Mulberry32)
 * with Gaussian (Box-Muller), Uniform, and Laplace distributions.
 */

export class SeededRNG {
  private state: number;

  constructor(seed: number) {
    // Normalize seed to an unsigned 32-bit integer
    const normalized = Number.isFinite(seed) ? Math.floor(seed) : 42;
    this.state = (normalized >>> 0) || 1;
  }

  /** Returns a uniform random number in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a standard normal random sample N(0, 1) via Box-Muller transform. */
  randn(): number {
    let u1 = 0;
    let u2 = 0;
    while (u1 <= 1e-12) u1 = this.next();
    u2 = this.next();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  /** Returns a normal random sample with given mean and variance. */
  normal(mean: number, variance: number): number {
    const std = Math.sqrt(Math.max(0, variance));
    return mean + std * this.randn();
  }

  /** Returns a uniform random sample with given mean and variance. */
  uniform(mean: number, variance: number): number {
    const halfWidth = Math.sqrt(3 * Math.max(0, variance));
    return mean + (this.next() * 2 - 1) * halfWidth;
  }

  /** Returns a zero-mean Laplace (double-exponential) sample with given variance. */
  laplace(variance: number): number {
    const b = Math.sqrt(Math.max(0, variance) / 2);
    const u = Math.max(1e-12, Math.min(1 - 1e-12, this.next())) - 0.5;
    return -b * Math.sign(u) * Math.log(1 - 2 * Math.abs(u));
  }
}

/** Generate a Gaussian white noise array. */
export function generateGaussianWhite(
  length: number,
  variance: number,
  seed: number,
  mean = 0
): number[] {
  const n = Math.max(1, Math.floor(length));
  const rng = new SeededRNG(seed);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    out[i] = rng.normal(mean, variance);
  }
  return out;
}

/** Generate a Uniform white noise array with exact target mean and variance. */
export function generateUniformWhite(
  length: number,
  variance: number,
  seed: number,
  mean = 0
): number[] {
  const n = Math.max(1, Math.floor(length));
  const rng = new SeededRNG(seed);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    out[i] = rng.uniform(mean, variance);
  }
  return out;
}

/** Generate a Uniform random signal on [low, high] with reproducible seed. */
export function generateUniformRange(
  length: number,
  low: number,
  high: number,
  seed: number
): number[] {
  const n = Math.max(1, Math.floor(length));
  const a = Math.min(low, high - 1e-6);
  const b = Math.max(high, a + 1e-6);
  const span = b - a;
  const rng = new SeededRNG(seed);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    out[i] = a + rng.next() * span;
  }
  return out;
}

/** Theoretical mean and variance of Uniform(a, b). */
export function uniformRangeTheory(low: number, high: number): { mean: number; variance: number } {
  const a = Math.min(low, high - 1e-6);
  const b = Math.max(high, a + 1e-6);
  return {
    mean: 0.5 * (a + b),
    variance: ((b - a) * (b - a)) / 12,
  };
}

/**
 * Generate an AR(1) correlated random process:
 * x[n] = a * x[n-1] + w[n]
 * Uses a 100-sample burn-in so the process starts in wide-sense stationarity.
 */
export function generateAR1(
  length: number,
  a: number,
  innovationVariance: number,
  seed: number,
  distribution: 'gaussian' | 'uniform' | 'laplace' = 'gaussian'
): number[] {
  const n = Math.max(1, Math.floor(length));
  const coeff = Math.max(-0.98, Math.min(0.98, a));
  const rng = new SeededRNG(seed);
  const burnIn = 100;
  let prev = 0;

  const draw = () => {
    if (distribution === 'uniform') return rng.uniform(0, innovationVariance);
    if (distribution === 'laplace') return rng.laplace(innovationVariance);
    return rng.normal(0, innovationVariance);
  };

  for (let i = 0; i < burnIn; i++) {
    prev = coeff * prev + draw();
  }

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    prev = coeff * prev + draw();
    out[i] = prev;
  }
  return out;
}

/**
 * Generate a periodic sinusoid with additive white Gaussian noise:
 * x[n] = A * sin(2 * pi * f * n / fs) + w[n]
 */
export function generateSinusoidPlusNoise(
  length: number,
  frequencyHz: number,
  fs: number,
  amplitude: number,
  noiseVariance: number,
  seed: number
): { signal: number[]; clean: number[]; noise: number[] } {
  const n = Math.max(1, Math.floor(length));
  const rng = new SeededRNG(seed);
  const clean = new Array<number>(n);
  const noise = new Array<number>(n);
  const signal = new Array<number>(n);
  const omega = (2 * Math.PI * frequencyHz) / Math.max(1e-6, fs);

  for (let i = 0; i < n; i++) {
    const s = amplitude * Math.sin(omega * i);
    const w = rng.normal(0, noiseVariance);
    clean[i] = s;
    noise[i] = w;
    signal[i] = s + w;
  }

  return { signal, clean, noise };
}

/**
 * Generate a deterministic pulse train / Barker-like chirp burst suitable for
 * radar, sonar, and synchronization delay detection.
 */
export function generateRadarPulse(
  length: number,
  pulseType: 'chirp' | 'barker' | 'gaussian-packet' = 'chirp'
): number[] {
  const n = Math.max(16, Math.floor(length));
  const out = new Array<number>(n).fill(0);
  const pulseLen = Math.min(Math.floor(n * 0.25), 64);
  const start = Math.floor(n * 0.1);

  if (pulseType === 'barker') {
    // Barker-13 sequence upsampled to fill pulseLen cleanly
    const barker13 = [1, 1, 1, 1, 1, -1, -1, 1, 1, -1, 1, -1, 1];
    const chipWidth = Math.max(2, Math.floor(pulseLen / barker13.length));
    for (let i = 0; i < barker13.length; i++) {
      for (let j = 0; j < chipWidth; j++) {
        const idx = start + i * chipWidth + j;
        if (idx < n) out[idx] = barker13[i];
      }
    }
    return out;
  }

  if (pulseType === 'gaussian-packet') {
    const center = start + pulseLen / 2;
    const sigma = pulseLen / 5;
    for (let i = start; i < start + pulseLen && i < n; i++) {
      const env = Math.exp(-0.5 * Math.pow((i - center) / sigma, 2));
      out[i] = env * Math.cos(2 * Math.PI * 0.14 * (i - center));
    }
    return out;
  }

  // Linear frequency modulated (LFM) chirp with Hann taper
  for (let i = 0; i < pulseLen && start + i < n; i++) {
    const u = i / Math.max(1, pulseLen - 1);
    const window = 0.5 * (1 - Math.cos(2 * Math.PI * u));
    const f0 = 0.04;
    const f1 = 0.28;
    const phase = 2 * Math.PI * (f0 * i + ((f1 - f0) / (2 * pulseLen)) * i * i);
    out[start + i] = window * Math.cos(phase);
  }
  return out;
}
