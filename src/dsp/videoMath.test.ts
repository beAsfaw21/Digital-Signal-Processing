import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeBrightnessSequence,
  computeFrameLuminance,
  generateSyntheticBrightness,
} from './videoMath';

test('computeFrameLuminance computes standard perceptual luminance Y = 0.299R + 0.587G + 0.114B', () => {
  const redPixel = new Uint8ClampedArray([255, 0, 0, 255]);
  const whiteAndBlack = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]);
  assert.ok(Math.abs(computeFrameLuminance(redPixel) - 0.299 * 255) < 1e-6);
  assert.ok(Math.abs(computeFrameLuminance(whiteAndBlack) - 127.5) < 1e-6);
});

test('computeFrameLuminance throws on empty or invalid RGBA buffer', () => {
  assert.throws(() => computeFrameLuminance(new Uint8ClampedArray([])), /Invalid RGBA/);
  assert.throws(() => computeFrameLuminance([10, 20, 30]), /Invalid RGBA/);
});

test('generateSyntheticBrightness returns bounded values in [0, 255] and is deterministic', () => {
  const a = generateSyntheticBrightness('lamp-flicker', 120, 9);
  const b = generateSyntheticBrightness('lamp-flicker', 120, 9);
  assert.equal(a.length, 120);
  assert.deepEqual(a, b);
  for (const v of a) {
    assert.ok(v >= 0 && v <= 255);
  }
  assert.throws(() => generateSyntheticBrightness('steady-scene', 5, 9), /at least 16/);
});

test('analyzeBrightnessSequence validates input length and finite numbers', () => {
  assert.throws(() => analyzeBrightnessSequence([1, 2, 3], 10, 5, 9), /at least 16/);
  const bad = new Array(20).fill(100);
  bad[7] = Number.NaN;
  assert.throws(() => analyzeBrightnessSequence(bad, 10, 5, 9), /non-finite/);
});

test('analyzeBrightnessSequence captures periodic correlation and degrades lag-1 with noise', () => {
  const clean = generateSyntheticBrightness('lamp-flicker', 160, 9);
  const lowNoise = analyzeBrightnessSequence(clean, 4, 40, 9, 'normalized');
  const highNoise = analyzeBrightnessSequence(clean, 1600, 40, 9, 'normalized');

  // Normalized zero lag is always 1.0
  assert.ok(Math.abs(lowNoise.zeroLagClean - 1) < 1e-9);
  assert.ok(Math.abs(lowNoise.zeroLagNoisy - 1) < 1e-9);

  // Periodic lamp flicker (period = 20 frames) yields high peak at lag 20
  assert.ok(lowNoise.cleanAutocorr[20] > 0.5, `Expected strong lag-20 peak, got ${lowNoise.cleanAutocorr[20]}`);

  // High noise lowers SNR and drops lag-1 normalized correlation relative to clean
  assert.ok(lowNoise.snrDb > highNoise.snrDb);
  assert.ok(highNoise.lag1Noisy < lowNoise.lag1Clean);

  // Variance of noisy sequence exceeds clean variance
  assert.ok(highNoise.noisyStats.variance > lowNoise.cleanStats.variance);
});

test('analyzeBrightnessSequence biased autocorrelation lag 0 equals AC variance (ddof=0)', () => {
  const clean = generateSyntheticBrightness('slow-drift', 80, 9);
  const res = analyzeBrightnessSequence(clean, 0, 20, 9, 'biased');
  const mean = clean.reduce((s, v) => s + v, 0) / clean.length;
  const popVar = clean.reduce((s, v) => s + (v - mean) ** 2, 0) / clean.length;
  assert.ok(Math.abs(res.zeroLagClean - popVar) < 1e-6);
  // Zero noise yields exact 0 variance
  assert.equal(res.noiseStats.variance, 0);
});
