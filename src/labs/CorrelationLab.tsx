import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import {
  generateAR1,
  generateGaussianWhite,
  generateRadarPulse,
  generateSinusoidPlusNoise,
} from '../dsp/prng';
import {
  autocorrelation,
  computeStats,
  crossCorrelation,
  delaySignal,
  lagProductBreakdown,
  theoreticalAR1Rxx,
  theoreticalSinusoidNoiseRxx,
  type CorrelationNorm,
} from '../dsp/math';
import { SignalChart } from '../components/SignalChart';
import { SIGNAL_COLORS } from '../components/signalColors';
import { buildColabInv3 } from '../dsp/colabSnippets';
import {
  ColabCodePanel,
  EquationBlock,
  InsightCallout,
  MetricTile,
  ModeSwitcher,
  SliderControl,
  type LearningMode,
} from '../components/LabUI';

import { Upload, X } from 'lucide-react';
import {
  computeAudioAutocorrelation,
  computeAudioCrossCorrelation,
} from '../dsp/audioMath';
import { TeachingSection } from '../components/TeachingSection';
import { useAudioLab } from '../context/AudioLabContext';

type SubMode = 'autocorr' | 'xcorr';
type AutoSignalType = 'white' | 'sinusoid' | 'ar1' | 'audio' | 'noisy-audio' | 'filtered-audio';
type PulseType = 'chirp' | 'barker' | 'gaussian-packet';

const DEFAULT_AUTO = {
  signalType: 'sinusoid' as AutoSignalType,
  variance: 0.6,
  arCoeff: 0.78,
  freqHz: 60,
  fs: 1000,
  length: 256,
  viewSamples: 96,
  maxLag: 30,
  norm: 'biased' as CorrelationNorm,
  seed: 42,
};

const DEFAULT_XCORR = {
  pulseType: 'chirp' as PulseType,
  delaySamples: 38,
  noiseVariance: 0.15,
  length: 220,
  fs: 1000,
  seed: 108,
  normalized: true,
};

export const CorrelationLab: React.FC = () => {
  const {
    recording,
    secondaryRecording,
    activeSamples,
    mixedAudio,
    filteredAudio,
    uploadSecondaryAudioFile,
    clearSecondaryAudio,
    setExp3Snapshot,
  } = useAudioLab();
  const [subMode, setSubMode] = useState<SubMode>('autocorr');
  const [mode, setMode] = useState<LearningMode>('experiment');

  // Autocorrelation state
  const [autoParams, setAutoParams] = useState(DEFAULT_AUTO);
  const [activeLag, setActiveLag] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // Cross-correlation state
  const [xcorrParams, setXcorrParams] = useState(DEFAULT_XCORR);
  const [xcorrSource, setXcorrSource] = useState<'synthetic' | 'audio-delay' | 'two-files'>('synthetic');
  const [audioDelaySamples, setAudioDelaySamples] = useState(400);
  const [audioNoiseRms, setAudioNoiseRms] = useState(0.05);

  // Animation loop for sliding lag demonstration
  useEffect(() => {
    if (!isPlaying || subMode !== 'autocorr') return;
    const timer = window.setInterval(() => {
      setActiveLag((prev) => {
        const next = prev + 1;
        return next > autoParams.maxLag ? -autoParams.maxLag : next;
      });
    }, 340);
    return () => window.clearInterval(timer);
  }, [isPlaying, subMode, autoParams.maxLag]);

  // Keep active lag inside bounds when maxLag changes
  useEffect(() => {
    setActiveLag((prev) => Math.max(-autoParams.maxLag, Math.min(autoParams.maxLag, prev)));
  }, [autoParams.maxLag]);

  const handleReset = () => {
    setIsPlaying(false);
    if (subMode === 'autocorr') {
      setAutoParams(DEFAULT_AUTO);
      setActiveLag(0);
    } else {
      setXcorrParams(DEFAULT_XCORR);
    }
  };

  const handleNewRealization = () => {
    if (subMode === 'autocorr') {
      setAutoParams((p) => ({ ...p, seed: (p.seed * 1664525 + 1013904223) % 9999 + 1 }));
    } else {
      setXcorrParams((p) => ({ ...p, seed: (p.seed * 1664525 + 1013904223) % 9999 + 1 }));
    }
  };

  // --- Autocorrelation Calculations ---
  const autoData = useMemo(() => {
    const { signalType, variance, arCoeff, freqHz, fs, length, maxLag, norm, seed } = autoParams;
    const safeLen = Math.max(32, length);
    let signal: number[];
    let clean: number[] | null = null;

    const isAudioModel =
      signalType === 'audio' || signalType === 'noisy-audio' || signalType === 'filtered-audio';
    const audioLen = Math.min(activeSamples.length, 4096);
    if (signalType === 'white') {
      signal = generateGaussianWhite(safeLen, variance, seed);
    } else if (signalType === 'ar1') {
      signal = generateAR1(safeLen, arCoeff, variance, seed, 'gaussian');
    } else if (signalType === 'audio') {
      signal = Array.from(activeSamples.subarray(0, audioLen));
    } else if (signalType === 'noisy-audio') {
      signal = Array.from(mixedAudio.noisy.subarray(0, audioLen));
    } else if (signalType === 'filtered-audio') {
      signal = Array.from(filteredAudio.subarray(0, audioLen));
    } else {
      const res = generateSinusoidPlusNoise(safeLen, freqHz, fs, 1.0, variance, seed);
      signal = res.signal;
      clean = res.clean;
    }

    const rxx = isAudioModel
      ? computeAudioAutocorrelation(signal, maxLag, norm)
      : autocorrelation(signal, maxLag, norm);
    const stats = computeStats(signal);

    // Additional comparison autocorrelation curves for AR(1) / White noise
    const whiteRef = generateGaussianWhite(safeLen, variance, seed);
    const rxxWhiteRef = autocorrelation(whiteRef, maxLag, norm);
    const arMidRef = generateAR1(safeLen, 0.5, variance, seed, 'gaussian');
    const rxxArMidRef = autocorrelation(arMidRef, maxLag, norm);

    let theoValues: number[];
    if (signalType === 'white') {
      theoValues = rxx.lags.map((k) => (k === 0 ? variance : 0));
    } else if (signalType === 'ar1') {
      theoValues = theoreticalAR1Rxx(rxx.lags, arCoeff, variance);
    } else {
      theoValues = theoreticalSinusoidNoiseRxx(rxx.lags, 1.0, freqHz, fs, variance);
    }

    if (norm === 'normalized') {
      const t0 = theoValues[rxx.lags.indexOf(0)] || 1;
      theoValues = theoValues.map((v) => v / t0);
    }

    const breakdown = lagProductBreakdown(signal, activeLag);
    const viewN = Math.min(safeLen, autoParams.viewSamples);
    const nAxis = Array.from({ length: viewN }, (_, i) => i);
    const activeLagIdx = rxx.lags.indexOf(activeLag);
    const activeRxx = activeLagIdx >= 0 ? rxx.values[activeLagIdx] : 0;
    const activeTheo = activeLagIdx >= 0 ? theoValues[activeLagIdx] : 0;
    const r0 = rxx.values[rxx.lags.indexOf(0)] ?? 0;

    return {
      signal,
      clean,
      nAxis,
      signalView: signal.slice(0, viewN),
      delayedView: breakdown.delayed.slice(0, viewN),
      productView: breakdown.products.slice(0, viewN),
      overlapCount: breakdown.overlapCount,
      rxx,
      rxxWhiteRef,
      rxxArMidRef,
      theoValues,
      stats,
      activeRxx,
      activeTheo,
      r0,
    };
  }, [autoParams, activeLag, activeSamples, mixedAudio.noisy, filteredAudio]);

  // Real audio cross-correlation (delayed copy or uploaded second recording)
  const audioXcorrData = useMemo(() => {
    const cap = Math.min(activeSamples.length, 16000);
    const refSig = activeSamples.subarray(0, cap);
    let rxSig: Float32Array;
    if (xcorrSource === 'two-files' && secondaryRecording) {
      const n2 = Math.min(cap, secondaryRecording.left.length);
      rxSig = secondaryRecording.left.subarray(0, n2);
    } else {
      const out = new Float32Array(cap);
      const noise = generateGaussianWhite(cap, audioNoiseRms * audioNoiseRms, xcorrParams.seed);
      const d = Math.max(0, Math.min(cap - 1, audioDelaySamples));
      for (let i = 0; i < cap; i++) {
        out[i] = (i >= d ? refSig[i - d] : 0) + noise[i];
      }
      rxSig = out;
    }
    const maxLag = Math.min(Math.max(800, audioDelaySamples + 250), Math.floor(cap / 2));
    const xc = computeAudioCrossCorrelation(refSig, rxSig, maxLag, recording.sampleRate, true);
    return { xc, refLen: refSig.length, rxLen: rxSig.length };
  }, [activeSamples, secondaryRecording, xcorrSource, audioDelaySamples, audioNoiseRms, xcorrParams.seed, recording.sampleRate]);

  // --- Cross-Correlation Calculations ---
  const xcorrData = useMemo(() => {
    const { pulseType, delaySamples, noiseVariance, length, fs, seed, normalized } = xcorrParams;
    const tx = generateRadarPulse(length, pulseType);
    const delayedClean = delaySignal(tx, delaySamples);
    const noise = generateGaussianWhite(length, noiseVariance, seed);
    const rx = delayedClean.map((v, i) => v + noise[i]);
    const maxLag = Math.min(length - 10, 120);
    const xc = crossCorrelation(tx, rx, maxLag, normalized);
    const nAxis = Array.from({ length }, (_, i) => i);
    const errorSamples = xc.peakLag - delaySamples;
    const errorMs = (errorSamples / fs) * 1000;
    const snrDb =
      noiseVariance > 0
        ? 10 * Math.log10(Math.max(1e-12, computeStats(delayedClean).power) / noiseVariance)
        : 60;

    return {
      tx,
      delayedClean,
      rx,
      noise,
      nAxis,
      xc,
      errorSamples,
      errorMs,
      snrDb,
    };
  }, [xcorrParams]);

  useEffect(() => {
    const isAudio = xcorrSource !== 'synthetic';
    setExp3Snapshot({
      sourceLabel:
        autoParams.signalType === 'audio'
          ? recording.name
          : autoParams.signalType === 'noisy-audio'
            ? `Noisy: ${recording.name}`
            : autoParams.signalType === 'filtered-audio'
              ? `Filtered: ${recording.name}`
              : `Synthetic (${autoParams.signalType})`,
      normMode: autoParams.norm,
      selectedLag: activeLag,
      selectedValue: autoData.activeRxx,
      xcorrPeakLag: isAudio ? audioXcorrData.xc.peakLag : xcorrData.xc.peakLag,
      xcorrPeakDelayMs: isAudio
        ? audioXcorrData.xc.peakDelayMs
        : (xcorrData.xc.peakLag / xcorrParams.fs) * 1000,
      xcorrPeakVal: isAudio ? audioXcorrData.xc.peakValue : xcorrData.xc.peakValue,
    });
  }, [autoParams, activeLag, autoData.activeRxx, xcorrSource, audioXcorrData, xcorrData, xcorrParams.fs, recording.name, setExp3Snapshot]);

  return (
    <section className="space-y-5">
      {/* Lab Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Investigation 3 · Group 9 Random Signals
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {subMode === 'autocorr' ? 'Autocorrelation Analysis' : 'Signal Delay Detection Laboratory'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl text-balance">
            {subMode === 'autocorr'
              ? 'Compare a discrete-time random signal against a delayed copy of itself to quantify memory, variance, and hidden periodicity.'
              : 'Identify the propagation delay between a transmitted waveform and a noisy received signal using cross-correlation.'}
          </p>
        </div>

        {/* Sub-mode Switcher (A.1 vs A.2) */}
        <div
          role="tablist"
          aria-label="Correlation mode"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 self-start"
        >
          <button
            role="tab"
            type="button"
            aria-selected={subMode === 'autocorr'}
            onClick={() => {
              setIsPlaying(false);
              setSubMode('autocorr');
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subMode === 'autocorr'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            A.1 Autocorrelation
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={subMode === 'xcorr'}
            onClick={() => {
              setIsPlaying(false);
              setSubMode('xcorr');
            }}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subMode === 'xcorr'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            A.2 Cross-Correlation
          </button>
        </div>
      </div>

      <ModeSwitcher
        mode={mode}
        onChange={setMode}
        onReset={handleReset}
        onNewRealization={handleNewRealization}
      />

      {/* ==================== A.1 AUTOCORRELATION ==================== */}
      {subMode === 'autocorr' && (
        <>
          {mode === 'learn' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  What Is Autocorrelation?
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Autocorrelation measures how similar a signal <span className="font-mono">x[n]</span> is to a time-shifted version of itself <span className="font-mono">x[n − k]</span> across different integer delays (called <strong>lags</strong> <span className="font-mono">k</span>). At zero lag (<span className="font-mono">k = 0</span>), the signal aligns perfectly with itself, so <span className="font-mono">Rxx[0] = E&#123;x²[n]&#125;</span> equals the signal’s average power—the maximum possible value.
                </p>
                <EquationBlock
                  equation="Rxx[k] = E{ x[n] · x[n − k] }"
                  pythonCode="rxx[k] = np.sum(x[k:] * x[:N - k]) / N  # biased estimator"
                  caption="Variables: x[n] is the discrete-time signal of length N; k is the integer lag in samples; E{·} denotes statistical expectation estimated via finite-sample averaging."
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3">
                    <div className="font-semibold text-slate-900 dark:text-white mb-1">1. White Noise</div>
                    <p className="text-slate-600 dark:text-slate-400">
                      Each sample is independent. For any k ≠ 0, positive and negative products cancel out, leaving Rxx[k] ≈ 0.
                    </p>
                  </div>
                  <div className="rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3">
                    <div className="font-semibold text-slate-900 dark:text-white mb-1">2. Sinusoid + Noise</div>
                    <p className="text-slate-600 dark:text-slate-400">
                      Noise collapses into a spike at k = 0, while the sinusoid repeats with peaks at multiples of its period T = fs / f₀.
                    </p>
                  </div>
                  <div className="rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 p-3">
                    <div className="font-semibold text-slate-900 dark:text-white mb-1">3. AR(1) Process</div>
                    <p className="text-slate-600 dark:text-slate-400">
                      x[n] = a·x[n−1] + w[n] remembers past samples. Its autocorrelation decays exponentially as σ_x²·a^|k|.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Step-by-Step Lag Intuition
                </h2>
                <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-400 list-decimal list-inside leading-relaxed">
                  <li>Pick a lag <span className="font-mono text-slate-900 dark:text-slate-200">k</span> (e.g., k = 0, 1, 2…).</li>
                  <li>Shift a copy of <span className="font-mono text-slate-900 dark:text-slate-200">x[n]</span> right by <span className="font-mono">k</span> samples to form <span className="font-mono">x[n−k]</span>.</li>
                  <li>Multiply overlapping pairs <span className="font-mono">x[n] · x[n−k]</span> at each index <span className="font-mono">n</span>.</li>
                  <li>Sum the products and divide by <span className="font-mono">N</span> (biased) or <span className="font-mono">N−|k|</span> (unbiased).</li>
                  <li>Repeat for every lag to build the symmetric curve <span className="font-mono">Rxx[−k] = Rxx[k]</span>.</li>
                </ol>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  Switch to <strong>Experiment</strong> mode and click <strong>Play Lag Sweep</strong> to watch this multiplication happen live.
                </div>
              </div>
            </div>
          )}

          {mode === 'application' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <InsightCallout title="Engineering Application: Pitch & Fundamental Period Estimation">
                <p>
                  In speech coding, ECG heart-rate monitors, and rotating machinery diagnostics, periodic signals are frequently buried in broadband sensor noise. A direct time-domain peak picker often triggers on random noise spikes.
                </p>
                <p>
                  By computing <span className="font-mono">Rxx[k]</span>, broadband noise concentrates at lag <span className="font-mono">k = 0</span>, while the first prominent peak at <span className="font-mono">k &gt; 0</span> directly exposes the fundamental period <span className="font-mono">T₀ = k / fs</span>.
                </p>
              </InsightCallout>
              <InsightCallout title="Normalization Conventions in Practice">
                <p>
                  <strong>Biased (1/N)</strong>: Used in spectral estimation because it guarantees a positive semi-definite sequence (PSD ≥ 0 everywhere). Amplitude tapers gently at large lags.
                </p>
                <p>
                  <strong>Unbiased (1/(N−|k|))</strong>: Removes the amplitude taper at large lags, though variance grows when overlap <span className="font-mono">N−|k|</span> gets small.
                </p>
                <p>
                  <strong>Normalized (Rxx[k]/Rxx[0])</strong>: Scales lag 0 to exactly 1.0 (correlation coefficient ρ ∈ [−1, 1]), ideal for comparing shape across signals of different power.
                </p>
              </InsightCallout>
            </div>
          )}

          {/* Main Interactive Split Workspace */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Control Deck */}
            <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Signal Model
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {[
                    { id: 'white', label: 'White Noise', eq: 'x[n] = w[n]' },
                    { id: 'sinusoid', label: 'Periodic Sinusoid + Noise', eq: 'sin(2πf₀n/fs) + w[n]' },
                    { id: 'ar1', label: 'Correlated AR(1) Process', eq: 'x[n] = a·x[n−1] + w[n]' },
                    { id: 'audio', label: 'Active Audio s[n]', eq: recording.name.slice(0, 24) },
                    { id: 'noisy-audio', label: 'Noisy Audio r[n]', eq: 's[n] + w[n]' },
                    { id: 'filtered-audio', label: 'Filtered Audio ŷ[n]', eq: 'H(z) r[n]' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setAutoParams((p) => ({ ...p, signalType: opt.id as AutoSignalType }))
                      }
                      className={`text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer ${
                        autoParams.signalType === opt.id
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div>{opt.label}</div>
                      <div className="font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                        {opt.eq}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <SliderControl
                  id="auto-var"
                  label="Noise Variance (σ_w²)"
                  value={autoParams.variance}
                  min={0.05}
                  max={4.0}
                  step={0.05}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => setAutoParams((p) => ({ ...p, variance: v }))}
                />

                {autoParams.signalType === 'ar1' && (
                  <SliderControl
                    id="auto-ar"
                    label="Correlation Coeff (a)"
                    value={autoParams.arCoeff}
                    min={-0.92}
                    max={0.92}
                    step={0.02}
                    format={(v) => v.toFixed(2)}
                    onChange={(v) => setAutoParams((p) => ({ ...p, arCoeff: v }))}
                    helper="Negative values alternate signs across lags."
                  />
                )}

                {autoParams.signalType === 'sinusoid' && (
                  <SliderControl
                    id="auto-freq"
                    label="Signal Frequency (f₀)"
                    value={autoParams.freqHz}
                    min={15}
                    max={220}
                    step={5}
                    unit="Hz"
                    onChange={(v) => setAutoParams((p) => ({ ...p, freqHz: v }))}
                    helper={`Period T = ${(autoParams.fs / autoParams.freqHz).toFixed(1)} samples at fs = ${autoParams.fs} Hz`}
                  />
                )}

                <SliderControl
                  id="auto-len"
                  label="Signal Length (N)"
                  value={autoParams.length}
                  min={64}
                  max={1024}
                  step={64}
                  unit="samples"
                  onChange={(v) => setAutoParams((p) => ({ ...p, length: v }))}
                />

                <SliderControl
                  id="auto-view"
                  label="Displayed Samples"
                  value={autoParams.viewSamples}
                  min={40}
                  max={Math.min(200, autoParams.length)}
                  step={8}
                  unit="samples"
                  onChange={(v) => setAutoParams((p) => ({ ...p, viewSamples: v }))}
                />

                <SliderControl
                  id="auto-maxlag"
                  label="Maximum Lag"
                  value={autoParams.maxLag}
                  min={10}
                  max={60}
                  step={5}
                  unit="samples"
                  onChange={(v) => setAutoParams((p) => ({ ...p, maxLag: v }))}
                />

                <SliderControl
                  id="auto-seed"
                  label="Random Seed"
                  value={autoParams.seed}
                  min={1}
                  max={999}
                  step={1}
                  onChange={(v) => setAutoParams((p) => ({ ...p, seed: v }))}
                />

                <div className="space-y-1.5">
                  <label
                    htmlFor="auto-norm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Normalization Convention
                  </label>
                  <select
                    id="auto-norm"
                    value={autoParams.norm}
                    onChange={(e) =>
                      setAutoParams((p) => ({ ...p, norm: e.target.value as CorrelationNorm }))
                    }
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="biased">Biased (÷ N)</option>
                    <option value="unbiased">Unbiased (÷ N − |k|)</option>
                    <option value="normalized">Normalized (÷ Rxx[0])</option>
                  </select>
                </div>
              </div>
            </aside>

            {/* 4-Panel Visualization Grid */}
            <div className="xl:col-span-9 space-y-4">
              {/* Top KPI Numerical Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <MetricTile
                  label={`Estimate Rxx[${activeLag}]`}
                  value={autoData.activeRxx.toFixed(3)}
                  sublabel={`Overlap: ${autoData.overlapCount} samples`}
                  tone="accent"
                />
                <MetricTile
                  label={`Theoretical Rxx[${activeLag}]`}
                  value={autoData.activeTheo.toFixed(3)}
                  sublabel={autoParams.norm === 'normalized' ? 'Normalized ρ' : 'Power units'}
                />
                <MetricTile
                  label="Zero-Lag Power Rxx[0]"
                  value={autoData.r0.toFixed(3)}
                  sublabel={`Sample E{x²} = ${autoData.stats.power.toFixed(3)}`}
                  tone="positive"
                />
                <MetricTile
                  label="Sample Variance"
                  value={autoData.stats.variance.toFixed(3)}
                  sublabel={`Mean μ̂ = ${autoData.stats.mean.toFixed(3)}`}
                />
              </div>

              {/* Above-the-Fold Interactive Lag Animation Strip */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Step lag backward"
                    onClick={() => {
                      setIsPlaying(false);
                      setActiveLag((k) => Math.max(-autoParams.maxLag, k - 1));
                    }}
                    className="p-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                        Pause Sweep
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        Play Lag Sweep
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Step lag forward"
                    onClick={() => {
                      setIsPlaying(false);
                      setActiveLag((k) => Math.min(autoParams.maxLag, k + 1));
                    }}
                    className="p-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2 mb-1">
                    <label
                      htmlFor="auto-lag"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Interactive Lag Shift (slide delayed signal x[n − k] across x[n])
                    </label>
                    <span className="font-mono text-xs font-semibold tabular-nums text-sky-700 dark:text-sky-400 shrink-0">
                      k = {activeLag} samples
                    </span>
                  </div>
                  <input
                    id="auto-lag"
                    type="range"
                    min={-autoParams.maxLag}
                    max={autoParams.maxLag}
                    step={1}
                    value={activeLag}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setActiveLag(parseInt(e.target.value, 10));
                    }}
                    className="dsp-slider w-full"
                  />
                </div>
              </div>

              {/* Panels 1 & 2: Original vs Delayed */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <SignalChart
                  title="1. Original & Delayed Signal"
                  subtitle={`Comparing x[n] with x[n − (${activeLag})] over first ${autoData.nAxis.length} samples`}
                  xLabel="Sample index n"
                  yLabel="Amplitude"
                  height={235}
                  precision={3}
                  testId="chart-autocorr-time"
                  series={[
                    {
                      id: 'orig',
                      label: 'x[n]',
                      x: autoData.nAxis,
                      y: autoData.signalView,
                      color: SIGNAL_COLORS.original,
                      strokeWidth: 1.8,
                    },
                    {
                      id: 'delayed',
                      label: `x[n−(${activeLag})]`,
                      x: autoData.nAxis,
                      y: autoData.delayedView,
                      color: SIGNAL_COLORS.noise,
                      dashed: true,
                      strokeWidth: 1.6,
                    },
                  ]}
                />

                <SignalChart
                  title="2. Instantaneous Product x[n] · x[n − k]"
                  subtitle="Positive bars add to Rxx[k]; negative bars subtract from it"
                  xLabel="Sample index n"
                  yLabel="Product"
                  height={235}
                  precision={3}
                  testId="chart-autocorr-product"
                  series={[
                    {
                      id: 'prod',
                      label: 'x[n]·x[n−k]',
                      x: autoData.nAxis,
                      y: autoData.productView,
                      color: SIGNAL_COLORS.correlation,
                      type: 'stem',
                    },
                  ]}
                />
              </div>

              {/* Panel 3: Autocorrelation vs Lag */}
              <SignalChart
                title="3. Autocorrelation Rxx[k] vs Lag k"
                subtitle={`Convention: ${autoParams.norm} · Solid stems = finite-sample estimate · Dashed = theoretical model`}
                xLabel="Lag k (samples)"
                yLabel={autoParams.norm === 'normalized' ? 'ρxx[k]' : 'Rxx[k]'}
                height={265}
                precision={3}
                testId="chart-autocorr-rxx"
                series={[
                  ...(autoParams.signalType === 'ar1'
                    ? [
                        {
                          id: 'rxx-white-cmp',
                          label: 'White (a=0)',
                          x: autoData.rxxWhiteRef.lags,
                          y: autoData.rxxWhiteRef.values,
                          color: SIGNAL_COLORS.psdBefore,
                          dashed: true,
                          strokeWidth: 1.2,
                          opacity: 0.75,
                        },
                        {
                          id: 'rxx-armid-cmp',
                          label: 'AR(1) (a=0.5)',
                          x: autoData.rxxArMidRef.lags,
                          y: autoData.rxxArMidRef.values,
                          color: SIGNAL_COLORS.received,
                          dashed: true,
                          strokeWidth: 1.4,
                          opacity: 0.9,
                        },
                      ]
                    : []),
                  {
                    id: 'rxx-est',
                    label:
                      autoParams.signalType === 'ar1'
                        ? `AR(1) (a=${autoParams.arCoeff.toFixed(2)})`
                        : 'Estimated Rxx[k]',
                    x: autoData.rxx.lags,
                    y: autoData.rxx.values,
                    color: SIGNAL_COLORS.correlation,
                    type: 'stem',
                  },
                  {
                    id: 'rxx-theo',
                    label: 'Theoretical',
                    x: autoData.rxx.lags,
                    y: autoData.theoValues,
                    color: SIGNAL_COLORS.theory,
                    dashed: true,
                    strokeWidth: 1.6,
                  },
                ]}
                markers={[
                  {
                    x: activeLag,
                    label: `k=${activeLag}`,
                    color: SIGNAL_COLORS.noise,
                    dashed: true,
                  },
                ]}
              />

              {/* Panel 4: Compact Numerical Lag Table & Explanation */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                      4. Numerical Autocorrelation Table
                    </h3>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      k = 0..8
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs font-mono tabular-nums">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="text-left font-medium px-3 py-2">Lag k</th>
                          <th className="text-right font-medium px-3 py-2">Estimated</th>
                          <th className="text-right font-medium px-3 py-2">Theoretical</th>
                          <th className="text-right font-medium px-3 py-2">Error</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[0, 1, 2, 3, 4, 5, 6, 8].map((lag) => {
                          const idx = autoData.rxx.lags.indexOf(lag);
                          if (idx < 0) return null;
                          const est = autoData.rxx.values[idx];
                          const theo = autoData.theoValues[idx];
                          const isActive = lag === Math.abs(activeLag);
                          return (
                            <tr
                              key={lag}
                              onClick={() => {
                                setIsPlaying(false);
                                setActiveLag(lag);
                              }}
                              className={`border-b last:border-b-0 border-slate-100 dark:border-slate-800/60 cursor-pointer transition-colors ${
                                isActive
                                  ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
                                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <td className="px-3 py-1.5 font-semibold">{lag}</td>
                              <td className="px-3 py-1.5 text-right">{est.toFixed(4)}</td>
                              <td className="px-3 py-1.5 text-right text-slate-500 dark:text-slate-400">
                                {theo.toFixed(4)}
                              </td>
                              <td className="px-3 py-1.5 text-right">
                                {(est - theo >= 0 ? '+' : '') + (est - theo).toFixed(4)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <InsightCallout title="Why Does Rxx[k] Look Like This?">
                    {autoParams.signalType === 'white' && (
                      <p>
                        Because independent samples have zero expected product at any nonzero lag, the estimate hovers near zero everywhere except <span className="font-mono">k = 0</span>. Increase <strong>Signal Length N</strong> from 64 to 1024 to watch the residual fluctuations shrink as <span className="font-mono">1/√N</span>.
                      </p>
                    )}
                    {autoParams.signalType === 'sinusoid' && (
                      <p>
                        Even with heavy noise, the sinusoidal peaks repeat every{' '}
                        <span className="font-mono">{(autoParams.fs / autoParams.freqHz).toFixed(1)}</span>{' '}
                        samples because the sinusoid stays coherent with itself while white noise only boosts <span className="font-mono">Rxx[0]</span>.
                      </p>
                    )}
                    {autoParams.signalType === 'ar1' && (
                      <p>
                        Each sample contains a fraction <span className="font-mono">a = {autoParams.arCoeff.toFixed(2)}</span> of the previous sample. That recursive memory produces an exponential envelope <span className="font-mono">a^|k|</span>. Try negative <span className="font-mono">a</span> to see alternating sign correlation.
                      </p>
                    )}
                  </InsightCallout>
                </div>
              </div>

              <ColabCodePanel
                title="Investigation 3: Autocorrelation Analysis"
                code={buildColabInv3({
                  n: autoParams.length,
                  a: autoParams.arCoeff,
                  variance: autoParams.variance,
                  maxLag: autoParams.maxLag,
                  seed: autoParams.seed,
                })}
              />
            </div>
          </div>
        </>
      )}

      {/* ==================== A.2 CROSS-CORRELATION ==================== */}
      {subMode === 'xcorr' && (
        <>
          {mode === 'learn' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Autocorrelation vs. Cross-Correlation
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-4xl">
                While autocorrelation compares a signal with itself, <strong>cross-correlation</strong> compares two different signals: a known transmitted template <span className="font-mono">x[n]</span> and a noisy received signal <span className="font-mono">y[n] = x[n − d] + w[n]</span>. Unlike autocorrelation, cross-correlation is not necessarily symmetric and its peak does not occur at zero lag—it occurs at the true relative delay <span className="font-mono">k = d</span>.
              </p>
              <EquationBlock
                equation="Rxy[k] = E{ y[n] · x[n − k] }   ⇒   argmax_k Rxy[k] = d̂"
                pythonCode="rxy = np.correlate(y, x, mode='full') / N; est_delay = lags[np.argmax(rxy)]"
                caption="Convention: Shifting the transmitted reference x[n] right by k samples aligns it with y[n] = x[n−d] + w[n] precisely when k = +d. (Equivalently E{x[n]y[n−k]} peaks at −d.)"
              />
            </div>
          )}

          {mode === 'application' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  title: 'Digital Comms Sync',
                  body: 'Receivers correlate incoming baseband streams against a known preamble sequence to lock frame and symbol timing before demodulation.',
                },
                {
                  title: 'Radar & Sonar',
                  body: 'Pulse compression uses LFM chirps so the cross-correlation spike reveals target range R = c·τ/2 even when the echo is below the noise floor.',
                },
                {
                  title: 'Signal Detection',
                  body: 'Cross-correlating against a template is the optimal matched filter in additive white Gaussian noise, maximizing output SNR at the arrival instant.',
                },
                {
                  title: 'Sensor Synchronization',
                  body: 'Microphone arrays and distributed accelerometers compute time-difference-of-arrival (TDOA) between sensors to localize acoustic or seismic sources.',
                },
              ].map((card) => (
                <InsightCallout key={card.title} title={card.title}>
                  <p>{card.body}</p>
                </InsightCallout>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Control Deck */}
            <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Transmitted Waveform x[n]
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {[
                    { id: 'chirp', label: 'Linear FM Chirp' },
                    { id: 'barker', label: 'Barker-13 Code' },
                    { id: 'gaussian-packet', label: 'Gaussian RF Packet' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setXcorrParams((p) => ({ ...p, pulseType: opt.id as PulseType }))
                      }
                      className={`text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer ${
                        xcorrParams.pulseType === opt.id
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <SliderControl
                  id="xc-delay"
                  label="True Channel Delay (d)"
                  value={xcorrParams.delaySamples}
                  min={0}
                  max={100}
                  step={1}
                  unit="samples"
                  onChange={(v) => setXcorrParams((p) => ({ ...p, delaySamples: v }))}
                  helper={`Time equivalent: ${((xcorrParams.delaySamples / xcorrParams.fs) * 1000).toFixed(1)} ms at ${xcorrParams.fs} Hz`}
                />

                <SliderControl
                  id="xc-noise"
                  label="Channel Noise Variance (σ_w²)"
                  value={xcorrParams.noiseVariance}
                  min={0.0}
                  max={2.5}
                  step={0.05}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => setXcorrParams((p) => ({ ...p, noiseVariance: v }))}
                  helper="Try raising variance past 1.0 to see matched-filter resilience."
                />

                <SliderControl
                  id="xc-seed"
                  label="Random Seed"
                  value={xcorrParams.seed}
                  min={1}
                  max={999}
                  step={1}
                  onChange={(v) => setXcorrParams((p) => ({ ...p, seed: v }))}
                />

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={xcorrParams.normalized}
                    onChange={(e) =>
                      setXcorrParams((p) => ({ ...p, normalized: e.target.checked }))
                    }
                    className="rounded border-slate-300 dark:border-slate-600 text-sky-600"
                  />
                  Normalize cross-correlation (ρxy ∈ [−1, 1])
                </label>
              </div>
            </aside>

            {/* 4-Panel Visualization Grid */}
            <div className="xl:col-span-9 space-y-4">
              {/* Numerical Summary */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <MetricTile
                  label="Actual Delay (d)"
                  value={`${xcorrParams.delaySamples}`}
                  unit="samples"
                  sublabel={`${((xcorrParams.delaySamples / xcorrParams.fs) * 1000).toFixed(1)} ms`}
                />
                <MetricTile
                  label="Estimated Delay (d̂)"
                  value={`${xcorrData.xc.peakLag}`}
                  unit="samples"
                  sublabel={`Peak = ${xcorrData.xc.peakValue.toFixed(3)}`}
                  tone="accent"
                />
                <MetricTile
                  label="Estimation Error"
                  value={`${xcorrData.errorSamples === 0 ? '0' : (xcorrData.errorSamples > 0 ? '+' : '') + xcorrData.errorSamples}`}
                  unit="samples"
                  sublabel={xcorrData.errorSamples === 0 ? 'Exact lock' : `${xcorrData.errorMs.toFixed(1)} ms offset`}
                  tone={Math.abs(xcorrData.errorSamples) <= 1 ? 'positive' : 'warning'}
                />
                <MetricTile
                  label="Channel SNR"
                  value={xcorrParams.noiseVariance > 0 ? xcorrData.snrDb.toFixed(1) : '∞'}
                  unit="dB"
                  sublabel={`σ_w² = ${xcorrParams.noiseVariance.toFixed(2)}`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <SignalChart
                  title="1. Transmitted Signal x[n]"
                  subtitle={`Known reference waveform (${xcorrParams.pulseType})`}
                  xLabel="Sample index n"
                  yLabel="Amplitude"
                  height={230}
                  precision={3}
                  testId="chart-xcorr-tx"
                  series={[
                    {
                      id: 'tx',
                      label: 'x[n] (Tx)',
                      x: xcorrData.nAxis,
                      y: xcorrData.tx,
                      color: SIGNAL_COLORS.original,
                      strokeWidth: 1.8,
                    },
                  ]}
                />

                <SignalChart
                  title="2. Noisy Delayed Received Signal y[n]"
                  subtitle={`y[n] = x[n − ${xcorrParams.delaySamples}] + w[n]`}
                  xLabel="Sample index n"
                  yLabel="Amplitude"
                  height={230}
                  precision={3}
                  testId="chart-xcorr-rx"
                  series={[
                    {
                      id: 'rx',
                      label: 'y[n] (Rx)',
                      x: xcorrData.nAxis,
                      y: xcorrData.rx,
                      color: SIGNAL_COLORS.received,
                      strokeWidth: 1.35,
                      opacity: 0.9,
                    },
                    {
                      id: 'clean-delayed',
                      label: 'Delayed x[n−d]',
                      x: xcorrData.nAxis,
                      y: xcorrData.delayedClean,
                      color: SIGNAL_COLORS.original,
                      dashed: true,
                      strokeWidth: 1.3,
                      opacity: 0.75,
                    },
                  ]}
                />
              </div>

              <SignalChart
                title="3. Cross-Correlation Rxy[k] (Delay Detector)"
                subtitle="Maximum peak identifies the best alignment between received echo and transmitted reference"
                xLabel="Lag k (samples)"
                yLabel={xcorrParams.normalized ? 'ρxy[k]' : 'Rxy[k]'}
                height={275}
                precision={3}
                testId="chart-xcorr-rxy"
                series={[
                  {
                    id: 'rxy',
                    label: 'Rxy[k]',
                    x: xcorrData.xc.lags,
                    y: xcorrData.xc.values,
                    color: SIGNAL_COLORS.correlation,
                    type: 'area',
                    strokeWidth: 1.8,
                  },
                ]}
                markers={[
                  {
                    x: xcorrParams.delaySamples,
                    label: `True d=${xcorrParams.delaySamples}`,
                    color: SIGNAL_COLORS.filtered,
                    dashed: true,
                  },
                  {
                    x: xcorrData.xc.peakLag,
                    label: `Est d̂=${xcorrData.xc.peakLag}`,
                    color: SIGNAL_COLORS.noise,
                  },
                ]}
              />

              <InsightCallout title="Why Cross-Correlation Beats Visual Inspection">
                <p>
                  At low SNR (try <span className="font-mono">σ_w² = 0.80</span>), the pulse in <span className="font-mono">y[n]</span> disappears into random noise fluctuations. Yet cross-correlation sums energy coherently across the entire pulse duration while noise cancels statistically, allowing the detector to recover <span className="font-mono">d̂ = {xcorrData.xc.peakLag}</span> with {xcorrData.errorSamples === 0 ? 'zero error' : `an error of ${xcorrData.errorSamples} samples`}.
                </p>
              </InsightCallout>
            </div>
          </div>

          {/* Real Uploaded Audio Cross-Correlation & Time-Delay Estimation */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Real Audio Cross-Correlation (Samples &amp; Milliseconds)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Reference A: {recording.name} ({recording.sampleRate.toLocaleString()} Hz)
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setXcorrSource('audio-delay')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    xcorrSource !== 'two-files'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Delayed Copy Test
                </button>
                <button
                  type="button"
                  onClick={() => setXcorrSource('two-files')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    xcorrSource === 'two-files'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Upload Recording B
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              {xcorrSource === 'two-files' ? (
                <div className="md:col-span-2 flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-sky-600 hover:bg-sky-700 text-white cursor-pointer">
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    Choose Recording B
                    <input
                      type="file"
                      accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadSecondaryAudioFile(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {secondaryRecording && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {secondaryRecording.name}
                      <button
                        type="button"
                        onClick={clearSecondaryAudio}
                        aria-label="Remove secondary recording"
                        className="p-0.5 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
              ) : (
                <>
                  <SliderControl
                    id="audio-xc-delay"
                    label="Artificial Delay"
                    value={audioDelaySamples}
                    min={0}
                    max={1500}
                    step={25}
                    unit="samples"
                    onChange={setAudioDelaySamples}
                    helper={`${((audioDelaySamples / recording.sampleRate) * 1000).toFixed(2)} ms`}
                  />
                  <SliderControl
                    id="audio-xc-noise"
                    label="Channel Noise RMS"
                    value={audioNoiseRms}
                    min={0}
                    max={0.25}
                    step={0.01}
                    format={(v) => v.toFixed(2)}
                    onChange={setAudioNoiseRms}
                  />
                </>
              )}
              <MetricTile
                label="Estimated Delay (samples)"
                value={`${audioXcorrData.xc.peakLag}`}
                unit="samples"
                tone="accent"
              />
              <MetricTile
                label="Estimated Delay (ms)"
                value={audioXcorrData.xc.peakDelayMs.toFixed(2)}
                unit="ms"
                sublabel={`Peak ρ = ${audioXcorrData.xc.peakValue.toFixed(3)}`}
                tone="positive"
              />
            </div>

            <SignalChart
              title="Audio Cross-Correlation Rxy[k] (FFT Accelerated)"
              subtitle={
                xcorrSource === 'two-files' && secondaryRecording
                  ? `Comparing "${recording.name}" vs "${secondaryRecording.name}"`
                  : `Peak at k = ${audioXcorrData.xc.peakLag} samples (${audioXcorrData.xc.peakDelayMs.toFixed(2)} ms)`
              }
              xLabel="Lag k (samples)"
              yLabel="Normalized ρxy[k]"
              height={220}
              precision={3}
              series={[
                {
                  id: 'axc',
                  label: 'ρxy[k]',
                  x: audioXcorrData.xc.lags,
                  y: audioXcorrData.xc.values,
                  color: SIGNAL_COLORS.correlation,
                  type: 'area',
                  strokeWidth: 1.6,
                },
              ]}
              markers={[
                {
                  x: audioXcorrData.xc.peakLag,
                  label: `Peak ${audioXcorrData.xc.peakLag}`,
                  color: SIGNAL_COLORS.noise,
                },
              ]}
            />
          </div>
        </>
      )}

      <TeachingSection
        testing="How temporal memory, periodicity, and time delays appear in autocorrelation Rxx[k] and cross-correlation Rxy[k] for both synthetic noise and uploaded audio."
        concept="Autocorrelation, Biased vs. Unbiased Estimators, Cross-Correlation & Time-Delay Estimation"
        equation="Rxx[k] = E{x[n] x[n−k]}   |   Rxy[k] = E{y[n] x[n−k]}   |   Δt = d̂ / fs"
        graphRepresents="Shifted waveform overlap, instantaneous sample products, Rxx[k] vs lag, and FFT cross-correlation peak locating relative delay in samples and milliseconds."
        expectedObservation="White noise collapses to lag 0; correlated AR(1) decays as a^|k|; periodic audio shows repeated peaks; cross-correlation peaks sharply at the true channel delay."
        actualInterpretation={`Currently viewing ${autoParams.signalType} (${autoParams.norm} estimator) with R[${activeLag}] = ${autoData.activeRxx.toFixed(4)}. Audio cross-correlation peak is ${audioXcorrData.xc.peakLag} samples (${audioXcorrData.xc.peakDelayMs.toFixed(2)} ms).`}
        application="Speech pitch detection, microphone array synchronization, echo cancellation, radar/sonar ranging, and acoustic event localization."
      />
    </section>
  );
};
