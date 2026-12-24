import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SeededRNG,
  generateAR1,
  generateGaussianWhite,
  generateUniformWhite,
  generateRadarPulse,
} from './prng';
import {
  computeStats,
  autocorrelation,
  crossCorrelation,
  delaySignal,
  welchPSD,
  theoreticalAR1Rxx,
  designWindowedSincLPF,
  designButterworthLPF,
  designMovingAverage,
  applyZeroPhaseFilter,
  filterMagSquaredResponse,
  computeSNRdb,
  computeHistogram,
} from './math';

test('SeededRNG is deterministic for the same seed', () => {
  const a = generateGaussianWhite(64, 2.0, 1234);
  const b = generateGaussianWhite(64, 2.0, 1234);
  const c = generateGaussianWhite(64, 2.0, 5678);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('Gaussian and Uniform white noise match target mean and variance at N=10000', () => {
  const g = generateGaussianWhite(10000, 4.0, 42, 1.5);
  const gs = computeStats(g);
  assert.ok(Math.abs(gs.mean - 1.5) < 0.1, `Gaussian mean off: ${gs.mean}`);
  assert.ok(Math.abs(gs.variance - 4.0) < 0.25, `Gaussian variance off: ${gs.variance}`);

  const u = generateUniformWhite(10000, 4.0, 42, -1.0);
  const us = computeStats(u);
  assert.ok(Math.abs(us.mean - -1.0) < 0.1, `Uniform mean off: ${us.mean}`);
  assert.ok(Math.abs(us.variance - 4.0) < 0.25, `Uniform variance off: ${us.variance}`);
});

test('White noise autocorrelation peaks at lag 0 and approaches 0 for k != 0', () => {
  const x = generateGaussianWhite(2048, 2.5, 99);
  const r = autocorrelation(x, 20, 'normalized');
  const zeroIdx = r.lags.indexOf(0);
  assert.equal(Math.round(r.values[zeroIdx] * 1000) / 1000, 1);

  const maxOffZero = Math.max(
    ...r.values.filter((_, i) => i !== zeroIdx).map((v) => Math.abs(v))
  );
  assert.ok(maxOffZero < 0.12, `Expected small off-zero correlation, got ${maxOffZero}`);
});

test('AR(1) autocorrelation matches theoretical Rxx[k] = varX * a^|k|', () => {
  const a = 0.75;
  const varW = 1.0;
  const x = generateAR1(8000, a, varW, 7);
  const emp = autocorrelation(x, 8, 'biased');
  const theo = theoreticalAR1Rxx(emp.lags, a, varW);

  for (let i = 0; i < emp.lags.length; i++) {
    assert.ok(
      Math.abs(emp.values[i] - theo[i]) < 0.25,
      `Lag ${emp.lags[i]} mismatch: emp=${emp.values[i].toFixed(3)}, theo=${theo[i].toFixed(3)}`
    );
  }
});

test('Cross-correlation accurately detects known delay on radar pulse', () => {
  const tx = generateRadarPulse(256, 'chirp');
  const trueDelay = 37;
  const rx = delaySignal(tx, trueDelay);
  const xcorr = crossCorrelation(tx, rx, 80, true);
  assert.equal(xcorr.peakLag, trueDelay);
  assert.ok(xcorr.peakValue > 0.99);
});

test('Welch PSD satisfies Parseval energy conservation for white noise', () => {
  const fs = 1000;
  const variance = 3.0;
  const x = generateGaussianWhite(8192, variance, 314);
  const stats = computeStats(x);
  const psd = welchPSD(x, fs, 256);

  // Average power integrated from PSD should be close to signal power
  const relErr = Math.abs(psd.avgPower - stats.power) / stats.power;
  assert.ok(relErr < 0.12, `Parseval error too large: avgPower=${psd.avgPower}, sigPower=${stats.power}`);
  // Expected one-sided flat PSD height = 2 * variance / fs = 0.006
  const expectedFlat = (2 * variance) / fs;
  const medianPsd = psd.psd.slice(1, -1).sort((a, b) => a - b)[Math.floor((psd.psd.length - 2) / 2)];
  assert.ok(Math.abs(medianPsd - expectedFlat) / expectedFlat < 0.15);
});

test('Low-pass filtering attenuates high-frequency noise power', () => {
  const fs = 1000;
  const w = generateGaussianWhite(4096, 2.0, 21);
  const lpf = designWindowedSincLPF(24, 100, fs);
  const y = applyZeroPhaseFilter(w, lpf);

  const pBefore = welchPSD(w, fs, 256);
  const pAfter = welchPSD(y, fs, 256);

  const highIdx = pBefore.frequencies.findIndex((f) => f >= 350);
  assert.ok(pAfter.psd[highIdx] < pBefore.psd[highIdx] * 0.05, 'High-freq PSD should drop dramatically');

  const magSq = filterMagSquaredResponse(lpf, [0, 400], fs);
  assert.ok(Math.abs(magSq[0] - 1) < 0.01);
  assert.ok(magSq[1] < 0.05);
});

test('Butterworth and Moving Average filters are stable and improve SNR on low-freq tone', () => {
  const fs = 1000;
  const n = 512;
  const clean = Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 20 * i) / fs));
  const noise = generateGaussianWhite(n, 0.8, 17);
  const noisy = clean.map((s, i) => s + noise[i]);

  const snrBefore = computeSNRdb(clean, noise);
  const butter = designButterworthLPF(80, fs);
  const recButter = applyZeroPhaseFilter(noisy, butter);
  const snrAfterButter = computeSNRdb(clean, recButter.map((v, i) => v - clean[i]));
  assert.ok(snrAfterButter > snrBefore + 4, `Expected SNR gain, got ${snrBefore} -> ${snrAfterButter}`);

  const ma = designMovingAverage(6);
  const recMA = applyZeroPhaseFilter(noisy, ma);
  const snrAfterMA = computeSNRdb(clean, recMA.map((v, i) => v - clean[i]));
  assert.ok(snrAfterMA > snrBefore + 3);
});

test('Histogram density integrates to approximately 1', () => {
  const rng = new SeededRNG(101);
  const samples = Array.from({ length: 1000 }, () => rng.normal(0, 1));
  const hist = computeHistogram(samples, 20);
  const integral = hist.density.reduce((acc, d) => acc + d * hist.binWidth, 0);
  assert.ok(Math.abs(integral - 1.0) < 0.01);
});

test('Welch PSD supports configurable overlap fraction and reports segment counts accurately', () => {
  const w = generateGaussianWhite(1024, 1.0, 55);
  const p0 = welchPSD(w, 1000, 128, 0);
  const p50 = welchPSD(w, 1000, 128, 0.5);
  const p75 = welchPSD(w, 1000, 128, 0.75);
  assert.equal(p0.overlapSamples, 0);
  assert.equal(p50.overlapSamples, 64);
  assert.equal(p75.overlapSamples, 96);
  assert.ok(p75.segmentCount > p50.segmentCount);
  assert.ok(p50.segmentCount > p0.segmentCount);
});
