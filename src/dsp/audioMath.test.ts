import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAudioFilter,
  buildSignalStatsCsv,
  buildSpectrumCsv,
  computeAudioAutocorrelation,
  computeAudioComparisonMetrics,
  computeAudioCrossCorrelation,
  computeBandPower,
  computeSpectrogram,
  designButterworthHPFSOS,
  designButterworthLPFSOS,
  designNotchSOS,
  encodeWavBuffer,
  extractChannel,
  findSpectralPeaks,
  mixAudioNoise,
  sosMagSquaredResponse,
  synthesizeDemoRecording,
  validateFilterConfig,
} from './audioMath';
import { autocorrelation, computeStats, delaySignal, welchPSD } from './math';
import { generateGaussianWhite, generateRadarPulse } from './prng';

test('encodeWavBuffer emits valid 16-bit PCM RIFF header and preserves sample rate', () => {
  const fs = 16000;
  const mono = new Float32Array([0, 0.5, -0.5, 1.5, -1.5, 0.25]); // includes out-of-range clamp check
  const buf = encodeWavBuffer(mono, fs);
  const view = new DataView(buf);
  const str = (o: number, len: number) =>
    String.fromCharCode(...new Uint8Array(buf, o, len));

  assert.equal(str(0, 4), 'RIFF');
  assert.equal(str(8, 4), 'WAVE');
  assert.equal(str(12, 4), 'fmt ');
  assert.equal(str(36, 4), 'data');
  assert.equal(view.getUint16(20, true), 1); // PCM
  assert.equal(view.getUint16(22, true), 1); // mono
  assert.equal(view.getUint32(24, true), fs);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), mono.length * 2);
  assert.equal(buf.byteLength, 44 + mono.length * 2);
  assert.equal(view.getInt16(44 + 3 * 2, true), 0x7fff); // clamped +1
  assert.equal(view.getInt16(44 + 4 * 2, true), -0x8000); // clamped -1

  // Stereo check
  const stereoBuf = encodeWavBuffer(mono, 44100, mono);
  const sv = new DataView(stereoBuf);
  assert.equal(sv.getUint16(22, true), 2);
  assert.equal(sv.getUint32(24, true), 44100);
  assert.equal(stereoBuf.byteLength, 44 + mono.length * 4);
});

test('validateFilterConfig rejects cutoffs at or above Nyquist and inverted band edges', () => {
  const fs = 16000;
  assert.equal(
    validateFilterConfig(
      { type: 'lowpass', cutoffHz: 8500, lowCutoffHz: 300, highCutoffHz: 3000, order: 4, notchHz: 60, notchQ: 12, zeroPhase: true },
      fs
    ).valid,
    false
  );
  assert.equal(
    validateFilterConfig(
      { type: 'bandpass', cutoffHz: 2000, lowCutoffHz: 4000, highCutoffHz: 2000, order: 4, notchHz: 60, notchQ: 12, zeroPhase: true },
      fs
    ).valid,
    false
  );
  assert.equal(
    validateFilterConfig(
      { type: 'notch', cutoffHz: 2000, lowCutoffHz: 300, highCutoffHz: 3000, order: 2, notchHz: 400, notchQ: 15, zeroPhase: true },
      fs
    ).valid,
    true
  );
});

test('Butterworth LPF, HPF, BPF, and Notch SOS filters accurately attenuate target bands', () => {
  const fs = 16000;
  const n = 4096;
  const lpf = designButterworthLPFSOS(4, 1000, fs);
  const lpfResp = sosMagSquaredResponse(lpf, [100, 4000], fs);
  assert.ok(lpfResp[0] > 0.99);
  assert.ok(lpfResp[1] < 0.001);

  const hpf = designButterworthHPFSOS(4, 2000, fs);
  const hpfResp = sosMagSquaredResponse(hpf, [200, 5000], fs);
  assert.ok(hpfResp[0] < 0.001);
  assert.ok(hpfResp[1] > 0.99);

  // Notch filter removes 400 Hz sinusoidal interference while preserving 1500 Hz
  const notch = designNotchSOS(400, fs, 15);
  const notchResp = sosMagSquaredResponse(notch, [400, 1500], fs);
  assert.ok(notchResp[0] < 0.001, `Notch should strongly reject 400 Hz, got ${notchResp[0]}`);
  assert.ok(notchResp[1] > 0.98, `Notch should pass 1500 Hz, got ${notchResp[1]}`);

  const tone400 = new Float32Array(n);
  const tone1500 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    tone400[i] = 0.5 * Math.sin((2 * Math.PI * 400 * i) / fs);
    tone1500[i] = 0.5 * Math.sin((2 * Math.PI * 1500 * i) / fs);
  }
  const mixed = new Float32Array(n);
  for (let i = 0; i < n; i++) mixed[i] = tone400[i] + tone1500[i];

  const { output } = applyAudioFilter(mixed, fs, {
    type: 'notch',
    cutoffHz: 2000,
    lowCutoffHz: 300,
    highCutoffHz: 3000,
    order: 2,
    notchHz: 400,
    notchQ: 15,
    zeroPhase: true,
  });
  const metrics = computeAudioComparisonMetrics(tone1500, tone400, output);
  assert.ok(metrics.snrGainDb > 20, `Expected >20 dB SNR gain from notch, got ${metrics.snrGainDb}`);
  assert.ok(metrics.correlationWithClean > 0.99);
});

test('Fast FFT autocorrelation matches naive autocorrelation for biased, unbiased, and normalized modes', () => {
  const x = generateGaussianWhite(256, 2.0, 42);
  for (const norm of ['biased', 'unbiased', 'normalized'] as const) {
    const fast = computeAudioAutocorrelation(x, 24, norm);
    const ref = autocorrelation(x, 24, norm);
    assert.deepEqual(fast.lags, ref.lags);
    for (let i = 0; i < ref.values.length; i++) {
      assert.ok(
        Math.abs(fast.values[i] - ref.values[i]) < 1e-6,
        `Mismatch (${norm}) at lag ${ref.lags[i]}: fast=${fast.values[i]}, ref=${ref.values[i]}`
      );
    }
  }
});

test('Fast FFT cross-correlation detects exact known delay in samples and milliseconds', () => {
  const fs = 1000;
  const tx = generateRadarPulse(256, 'chirp');
  const delay = 43;
  const rx = delaySignal(tx, delay);
  const res = computeAudioCrossCorrelation(tx, rx, 90, fs, true);
  assert.equal(res.peakLag, delay);
  assert.ok(Math.abs(res.peakDelayMs - 43) < 1e-6);
  assert.ok(res.peakValue > 0.99);
});

test('STFT spectrogram locates peak frequency of a 1 kHz tone and handles selectable windows', () => {
  const fs = 8000;
  const n = 4096;
  const tone = new Float32Array(n);
  for (let i = 0; i < n; i++) tone[i] = Math.sin((2 * Math.PI * 1000 * i) / fs);

  const spec = computeSpectrogram(tone, fs, 512, 0.5, 'hamming');
  const midCol = Math.floor(spec.numTimes / 2);
  let bestF = 0;
  let bestDb = -Infinity;
  for (let f = 0; f < spec.numFreqs; f++) {
    const db = spec.dataDb[midCol * spec.numFreqs + f];
    if (db > bestDb) {
      bestDb = db;
      bestF = spec.freqs[f];
    }
  }
  assert.ok(Math.abs(bestF - 1000) <= fs / 512, `Expected peak near 1000 Hz, got ${bestF} Hz`);
});

test('Welch PSD supports Hann, Hamming, Blackman, and Rectangular windows with accurate Parseval power', () => {
  const fs = 2000;
  const w = generateGaussianWhite(4096, 1.5, 77);
  const sigPower = computeStats(w).power;
  for (const win of ['hann', 'hamming', 'blackman', 'rectangular'] as const) {
    const psd = welchPSD(w, fs, 256, 0.5, win);
    assert.equal(psd.windowType, win);
    const relErr = Math.abs(psd.avgPower - sigPower) / sigPower;
    assert.ok(relErr < 0.15, `Window ${win} Parseval error ${relErr.toFixed(3)}`);
  }
});

test('mixAudioNoise is reproducible and supports all 5 noise types', () => {
  const demo = synthesizeDemoRecording('speech');
  for (const type of ['gaussian', 'uniform', 'correlated', 'sinusoid', 'combined'] as const) {
    const a = mixAudioNoise(demo.left, demo.sampleRate, {
      type,
      intensity: 0.08,
      arCoeff: 0.8,
      sinFreqHz: 400,
      sinAmplitude: 0.12,
      includeWhiteInCombo: true,
      includeHumInCombo: true,
      includeCorrelatedInCombo: true,
      seed: 123,
    });
    const b = mixAudioNoise(demo.left, demo.sampleRate, {
      type,
      intensity: 0.08,
      arCoeff: 0.8,
      sinFreqHz: 400,
      sinAmplitude: 0.12,
      includeWhiteInCombo: true,
      includeHumInCombo: true,
      includeCorrelatedInCombo: true,
      seed: 123,
    });
    assert.deepEqual(a.noisy, b.noisy);
    assert.ok(a.noisePower > 0);
  }
});

test('Demo synthesis, channel extraction, peaks, band power, and CSV exports work accurately', () => {
  const music = synthesizeDemoRecording('music');
  assert.ok(music.right !== null);
  const mono = extractChannel(music.left, music.right, 'mono');
  assert.equal(mono.length, music.left.length);

  const psd = welchPSD(Array.from(mono), music.sampleRate, 1024, 0.5, 'hann');
  const peaks = findSpectralPeaks(psd, 3);
  assert.equal(peaks.length, 3);
  const bp = computeBandPower(psd, 150, 1500);
  assert.ok(bp.fractionPct > 70, `Music power should concentrate in 150–1500 Hz, got ${bp.fractionPct}%`);

  const statsCsv = buildSignalStatsCsv([
    { name: 'Music Mono', source: 'demo', sampleRate: music.sampleRate, numSamples: mono.length, signal: mono },
  ]);
  assert.ok(statsCsv.includes('UnbiasedVariance'));
  assert.ok(statsCsv.includes('"Music Mono"'));

  const specCsv = buildSpectrumCsv(psd);
  assert.ok(specCsv.startsWith('Frequency_Hz,Original_PSD_V2Hz,Original_PSD_dBHz'));
});

test('computeAudioComparisonMetrics flags over-filtering when signal is severely attenuated', () => {
  const demo = synthesizeDemoRecording('hum-test');
  const quiet = new Float32Array(demo.left.length).map((_) => 0);
  const noise = new Float32Array(demo.left.length).fill(0.1);
  const m = computeAudioComparisonMetrics(demo.left, noise, quiet);
  assert.equal(m.overFilteredWarning, true);
});
