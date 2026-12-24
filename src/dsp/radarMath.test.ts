import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPEED_OF_LIGHT,
  rangeResolutionM,
  rangeToDelaySamples,
  delaySamplesToRange,
  generateAR1Stationary,
  computeNonNegativeAutocorr,
  generateRadarPulseSimple,
  simulateRadarScenario,
  runRadarNoiseSweep,
} from './radarMath';
import { computeStats } from './math';

test('Round-trip radar range conversions satisfy R = c * tau / 2', () => {
  const fs = 10e6; // 10 MHz -> 15 m per sample
  assert.equal(rangeResolutionM(fs), SPEED_OF_LIGHT / (2 * fs));
  assert.equal(rangeResolutionM(fs), 15);

  const delay = rangeToDelaySamples(3000, fs);
  assert.equal(delay, 200);
  assert.equal(delaySamplesToRange(delay, fs), 3000);
});

test('AR(1) stationary generator discards transient and has rho[0] = 1', () => {
  const a = 0.9;
  const x = generateAR1Stationary(12000, a, 1.0, 9, 500);
  assert.equal(x.length, 12000);
  // Stationary variance is sigma_w^2 / (1 - a^2) = 1 / 0.19 ≈ 5.263
  const stats = computeStats(x);
  assert.ok(stats.variance > 3.5 && stats.variance < 7.5, `Unexpected AR(1) variance: ${stats.variance}`);

  const rho = computeNonNegativeAutocorr(x, 20, 'normalized');
  assert.equal(rho.lags[0], 0);
  assert.ok(Math.abs(rho.values[0] - 1) < 1e-9);
  assert.ok(Math.abs(rho.values[1] - a) < 0.08, `Expected rho[1] near ${a}, got ${rho.values[1]}`);
});

test('Simple radar pulse stays within window and has finite positive energy', () => {
  const pulse = generateRadarPulseSimple(256, 'sinusoid', 40, 6);
  assert.equal(pulse.length, 256);
  const energy = pulse.reduce((acc, v) => acc + v * v, 0);
  assert.ok(energy > 1);
  assert.equal(pulse[200], 0);
});

test('Single-target radar simulation detects exact delay and distance at low noise', () => {
  const result = simulateRadarScenario({
    length: 800,
    fsHz: 10e6,
    pulseType: 'sinusoid',
    pulseSamples: 40,
    pulseCycles: 6,
    noiseVariance: 0.02,
    seed: 9,
    targets: [{ id: 1, distanceM: 3000, amplitude: 0.85 }],
  });

  assert.equal(result.detections.length, 1);
  const det = result.detections[0];
  assert.equal(det.trueDelaySamples, 200);
  assert.equal(det.estimatedDelaySamples, 200);
  assert.equal(det.distanceErrorM, 0);
  assert.equal(det.detected, true);
  const expectedSnr = 10 * Math.log10(result.signalPower / result.noisePower);
  assert.ok(Math.abs(result.snrDb - expectedSnr) < 1e-9);
  assert.ok(result.snrDb < 0, `Expected negative window SNR at sigma^2=0.02, got ${result.snrDb}`);

  const ultraLowNoise = simulateRadarScenario({
    length: 800,
    fsHz: 10e6,
    pulseType: 'sinusoid',
    pulseSamples: 40,
    pulseCycles: 6,
    noiseVariance: 0.001,
    seed: 9,
    targets: [{ id: 1, distanceM: 3000, amplitude: 0.85 }],
  });
  assert.ok(ultraLowNoise.snrDb > 0);
});

test('Two-target radar simulation separates and estimates both targets accurately', () => {
  const result = simulateRadarScenario({
    length: 1000,
    fsHz: 10e6,
    pulseType: 'sinusoid',
    pulseSamples: 40,
    pulseCycles: 6,
    noiseVariance: 0.01,
    seed: 9,
    targets: [
      { id: 1, distanceM: 3000, amplitude: 0.9 },
      { id: 2, distanceM: 6750, amplitude: 0.65 },
    ],
  });

  assert.equal(result.detections.length, 2);
  for (const det of result.detections) {
    assert.equal(det.detected, true);
    assert.equal(det.distanceErrorM, 0);
  }
  assert.equal(result.detections[0].estimatedDelaySamples, 200);
  assert.equal(result.detections[1].estimatedDelaySamples, 450);
});

test('Radar noise sweep shows monotonically decreasing SNR from Low to High noise', () => {
  const sweep = runRadarNoiseSweep(
    {
      length: 800,
      fsHz: 10e6,
      pulseType: 'sinusoid',
      pulseSamples: 40,
      pulseCycles: 6,
      noiseVariance: 0.05,
      seed: 9,
      targets: [{ id: 1, distanceM: 3000, amplitude: 0.85 }],
    },
    [0.02, 0.25, 2.5]
  );

  assert.equal(sweep.length, 3);
  assert.ok(sweep[0].snrDb > sweep[1].snrDb);
  assert.ok(sweep[1].snrDb > sweep[2].snrDb);
  assert.equal(sweep[0].detected, true);
});
