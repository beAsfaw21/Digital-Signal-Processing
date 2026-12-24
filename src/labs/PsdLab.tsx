import React, { useEffect, useMemo, useState } from 'react';
import { generateAR1, generateGaussianWhite } from '../dsp/prng';
import {
  applyZeroPhaseFilter,
  autocorrelation,
  computeStats,
  designWindowedSincLPF,
  filterMagSquaredResponse,
  theoreticalAR1PSD,
  theoreticalAR1Rxx,
  theoreticalWhitePSD,
  welchPSD,
  type WindowType,
} from '../dsp/math';
import { computeBandPower, findSpectralPeaks } from '../dsp/audioMath';
import { SignalChart } from '../components/SignalChart';
import { SIGNAL_COLORS } from '../components/signalColors';
import { buildColabInv4 } from '../dsp/colabSnippets';
import { TeachingSection } from '../components/TeachingSection';
import { useAudioLab } from '../context/AudioLabContext';
import {
  ColabCodePanel,
  EquationBlock,
  InsightCallout,
  MetricTile,
  ModeSwitcher,
  SliderControl,
  type LearningMode,
} from '../components/LabUI';

type PsdScenario = 'audio' | 'white' | 'ar1' | 'compare' | 'filtered';

const DEFAULT_PSD = {
  scenario: 'compare' as PsdScenario,
  fs: 1000,
  variance: 1.5,
  length: 2048,
  arCoeff: 0.78,
  cutoffHz: 140,
  filterOrder: 24,
  segmentLength: 256,
  overlapPct: 50,
  windowType: 'hann' as WindowType,
  bandLowHz: 150,
  bandHighHz: 1200,
  scaleDb: false,
  seed: 42,
};

export const PsdLab: React.FC = () => {
  const { recording, activeSamples, mixedAudio, filteredAudio, setExp4Snapshot } = useAudioLab();
  const [mode, setMode] = useState<LearningMode>('experiment');
  const [params, setParams] = useState(DEFAULT_PSD);

  const handleReset = () => setParams(DEFAULT_PSD);
  const handleNewRealization = () =>
    setParams((p) => ({ ...p, seed: ((p.seed * 1664525 + 1013904223) % 9999) + 1 }));

  const safeCutoff = Math.min(params.cutoffHz, Math.floor(params.fs * 0.45));

  const data = useMemo(() => {
    const {
      scenario,
      fs,
      variance,
      length,
      arCoeff,
      filterOrder,
      segmentLength,
      overlapPct,
      seed,
    } = params;
    const fc = Math.max(Math.round(fs * 0.02), Math.min(Math.round(fs * 0.45), safeCutoff));
    const maxLag = 24;
    const overlapFrac = overlapPct / 100;

    const effectiveFs = scenario === 'audio' ? recording.sampleRate : fs;
    const audioCap = Math.min(activeSamples.length, 32768);
    const rawWhite = generateGaussianWhite(
      scenario === 'audio' ? audioCap : length,
      scenario === 'audio' ? Math.max(0.0005, computeStats(Array.from(activeSamples.subarray(0, audioCap))).variance) : variance,
      seed
    );
    let primarySignal = rawWhite;
    let secondarySignal: number[] | null = null;
    let midArSignal: number[] | null = null;
    let audioFiltSig: number[] | null = null;
    let filterLabel = '';

    if (scenario === 'audio') {
      primarySignal = Array.from(activeSamples.subarray(0, audioCap));
      secondarySignal = Array.from(mixedAudio.noisy.subarray(0, audioCap));
      audioFiltSig = Array.from(filteredAudio.subarray(0, audioCap));
      midArSignal = rawWhite;
    } else if (scenario === 'ar1') {
      primarySignal = generateAR1(length, arCoeff, variance, seed, 'gaussian');
    } else if (scenario === 'compare') {
      primarySignal = generateAR1(length, arCoeff, variance, seed, 'gaussian');
      midArSignal = generateAR1(length, 0.45, variance, seed + 1, 'gaussian');
      secondarySignal = rawWhite;
    } else if (scenario === 'filtered') {
      const lpf = designWindowedSincLPF(filterOrder, fc, fs);
      filterLabel = lpf.label;
      secondarySignal = rawWhite;
      primarySignal = applyZeroPhaseFilter(rawWhite, lpf);
    }

    const psdMain = welchPSD(
      primarySignal,
      effectiveFs,
      Math.min(segmentLength, primarySignal.length),
      overlapFrac,
      params.windowType
    );
    const psdBefore = secondarySignal
      ? welchPSD(secondarySignal, effectiveFs, Math.min(segmentLength, secondarySignal.length), overlapFrac, params.windowType)
      : null;
    const psdMidAr = midArSignal
      ? welchPSD(midArSignal, effectiveFs, Math.min(segmentLength, midArSignal.length), overlapFrac, params.windowType)
      : null;
    const psdAudioFilt = audioFiltSig
      ? welchPSD(audioFiltSig, effectiveFs, Math.min(segmentLength, audioFiltSig.length), overlapFrac, params.windowType)
      : null;

    let theoPsd: number[];
    if (scenario === 'white' || scenario === 'audio') {
      const varRef = scenario === 'audio' ? computeStats(rawWhite).variance : variance;
      theoPsd = theoreticalWhitePSD(psdMain.frequencies, varRef, effectiveFs);
    } else if (scenario === 'ar1' || scenario === 'compare') {
      theoPsd = theoreticalAR1PSD(psdMain.frequencies, arCoeff, variance, effectiveFs);
    } else {
      const lpf = designWindowedSincLPF(filterOrder, fc, effectiveFs);
      const magSq = filterMagSquaredResponse(lpf, psdMain.frequencies, effectiveFs);
      const flat = theoreticalWhitePSD(psdMain.frequencies, variance, effectiveFs);
      theoPsd = magSq.map((m, i) => m * flat[i]);
    }

    const rxxMain = autocorrelation(primarySignal, maxLag, 'biased');
    const rxxBefore = secondarySignal ? autocorrelation(secondarySignal, maxLag, 'biased') : null;
    const rxxTheo =
      scenario === 'ar1' || scenario === 'compare'
        ? theoreticalAR1Rxx(rxxMain.lags, arCoeff, variance)
        : scenario === 'white'
          ? rxxMain.lags.map((k) => (k === 0 ? variance : 0))
          : null;

    const statsMain = computeStats(primarySignal);
    const statsBefore = secondarySignal ? computeStats(secondarySignal) : null;
    const displayLen = Math.min(180, length);
    const nAxis = Array.from({ length: displayLen }, (_, i) => i);

    const toDb = (arr: number[]) => arr.map((v) => 10 * Math.log10(Math.max(1e-10, v)));

    const powerRetentionPct =
      statsBefore && statsBefore.power > 0 ? (statsMain.power / statsBefore.power) * 100 : 100;

    const topPeaks = findSpectralPeaks(psdMain, 5);
    const bandInfo = computeBandPower(psdMain, params.bandLowHz, params.bandHighHz);

    return {
      effectiveFs,
      nAxis,
      primaryView: primarySignal.slice(0, displayLen),
      secondaryView: secondarySignal ? secondarySignal.slice(0, displayLen) : null,
      psdMain,
      psdBefore,
      psdMidAr,
      psdAudioFilt,
      psdMainY: params.scaleDb ? psdMain.psdDb : psdMain.psd,
      psdBeforeY: psdBefore ? (params.scaleDb ? psdBefore.psdDb : psdBefore.psd) : null,
      psdMidArY: psdMidAr ? (params.scaleDb ? psdMidAr.psdDb : psdMidAr.psd) : null,
      psdAudioFiltY: psdAudioFilt ? (params.scaleDb ? psdAudioFilt.psdDb : psdAudioFilt.psd) : null,
      theoPsdY: params.scaleDb ? toDb(theoPsd) : theoPsd,
      rxxMain,
      rxxBefore,
      rxxTheo,
      statsMain,
      statsBefore,
      filterLabel,
      fc,
      powerRetentionPct,
      topPeaks,
      bandInfo,
    };
  }, [params, safeCutoff, recording.sampleRate, activeSamples, mixedAudio.noisy, filteredAudio]);

  useEffect(() => {
    setExp4Snapshot({
      sourceLabel: params.scenario === 'audio' ? recording.name : `Synthetic (${params.scenario})`,
      windowType: params.windowType,
      segmentLength: params.segmentLength,
      overlapPct: params.overlapPct,
      peakFreqHz: data.topPeaks[0]?.frequencyHz ?? 0,
      peakPsdDb: data.topPeaks[0]?.psdDb ?? -100,
      avgPower: data.psdMain.avgPower,
    });
  }, [params.scenario, params.windowType, params.segmentLength, params.overlapPct, recording.name, data, setExp4Snapshot]);

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Investigation 4 · Group 9 Random Signals
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Power Spectral Density
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl text-balance">
            Estimate PSD with Welch’s method, compare white noise against multiple AR(1) correlation coefficients, and verify the Wiener–Khinchin theorem.
          </p>
        </div>

        {/* Scale toggle */}
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 self-start">
          <button
            type="button"
            onClick={() => setParams((p) => ({ ...p, scaleDb: false }))}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !params.scaleDb
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Linear (V²/Hz)
          </button>
          <button
            type="button"
            onClick={() => setParams((p) => ({ ...p, scaleDb: true }))}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              params.scaleDb
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Log (dB/Hz)
          </button>
        </div>
      </div>

      <ModeSwitcher
        mode={mode}
        onChange={setMode}
        onReset={handleReset}
        onNewRealization={handleNewRealization}
      />

      {mode === 'learn' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              The Wiener–Khinchin Theorem
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Because random signals do not decay to zero over infinite time, engineers analyze their average power per unit frequency—the <strong>Power Spectral Density (PSD)</strong>. The Wiener–Khinchin theorem proves that the PSD is the exact Discrete-Time Fourier Transform (DTFT) of the autocorrelation sequence.
            </p>
            <EquationBlock
              equation="Sx(e^jω) = Σ_k Rxx[k] · e^(−jωk)     |     Sy(f) = |H(f)|² · Sx(f)"
              pythonCode="f, Pxx = scipy.signal.welch(x, fs=fs, window='hann', nperseg=L)"
              caption="Integrating the one-sided PSD across frequency 0..fs/2 yields the total average signal power E{x²[n]} (Parseval’s theorem)."
            />
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Why Use Welch’s Method?
            </h2>
            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-400 list-decimal list-inside leading-relaxed">
              <li>Split the long signal into overlapping segments of length <span className="font-mono">L</span> (50% overlap).</li>
              <li>Multiply each segment by a smooth Hann window to reduce spectral leakage.</li>
              <li>Compute each segment’s scaled FFT squared magnitude (periodogram).</li>
              <li>Average all periodograms together to reduce estimation variance dramatically.</li>
              <li>Trade-off: Shorter segments give smoother estimates (lower variance) but blur sharp spectral features (wider frequency bins).</li>
            </ol>
          </div>
        </div>
      )}

      {mode === 'application' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <InsightCallout title="Key Experiment: Filtering Shapes Noise, It Doesn’t Erase Everything">
            <p>
              In <strong>Low-Pass Filtered White Noise</strong>, compare the flat slate curve (before filtering) with the blue curve (after filtering). Frequencies above the cutoff <span className="font-mono">fc</span> drop steeply, but <strong>passband noise below fc remains unchanged</strong>.
            </p>
            <p>
              Notice how the autocorrelation simultaneously widens from a single spike at lag 0 into a multi-sample oscillating lobe: restricting frequency bandwidth inevitably introduces time-domain correlation between neighboring samples.
            </p>
          </InsightCallout>
          <InsightCallout title="Where Engineers Use PSD Estimation">
            <p>
              Spectrum analyzers and SDR receivers use Welch PSD plots to measure receiver noise floors, detect narrowband interferers, verify anti-aliasing filters before ADC sampling, and monitor mechanical bearing vibrations in predictive maintenance.
            </p>
          </InsightCallout>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
              Signal Scenario
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {[
                { id: 'compare', label: 'Compare White vs. AR(1)', sub: 'a=0, a=0.45, and custom a' },
                { id: 'audio', label: 'Active Audio PSD', sub: recording.name.slice(0, 26) },
                { id: 'white', label: 'White Noise', sub: 'Flat theoretical PSD' },
                { id: 'ar1', label: 'Correlated AR(1) Noise', sub: 'Single colored spectrum' },
                { id: 'filtered', label: 'Low-Pass Filtered White Noise', sub: 'Before vs after overlay' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setParams((p) => ({ ...p, scenario: opt.id as PsdScenario }))}
                  className={`text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer ${
                    params.scenario === opt.id
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div>{opt.label}</div>
                  <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">
                    {opt.sub}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <SliderControl
              id="psd-fs"
              label="Sampling Frequency (fs)"
              value={params.fs}
              min={400}
              max={4000}
              step={200}
              unit="Hz"
              onChange={(v) => setParams((p) => ({ ...p, fs: v }))}
              helper={`Nyquist limit: ${params.fs / 2} Hz`}
            />

            <SliderControl
              id="psd-var"
              label="Input Noise Variance (σ_w²)"
              value={params.variance}
              min={0.1}
              max={5.0}
              step={0.1}
              format={(v) => v.toFixed(1)}
              onChange={(v) => setParams((p) => ({ ...p, variance: v }))}
            />

            <SliderControl
              id="psd-len"
              label="Signal Length (N)"
              value={params.length}
              min={256}
              max={4096}
              step={256}
              unit="samples"
              onChange={(v) => setParams((p) => ({ ...p, length: v }))}
            />

            {(params.scenario === 'ar1' || params.scenario === 'compare') && (
              <SliderControl
                id="psd-ar"
                label="AR(1) Coefficient (a)"
                value={params.arCoeff}
                min={-0.9}
                max={0.9}
                step={0.02}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setParams((p) => ({ ...p, arCoeff: v }))}
                helper="a > 0 shifts power low; a < 0 shifts power high."
              />
            )}

            {params.scenario === 'filtered' && (
              <>
                <SliderControl
                  id="psd-fc"
                  label="Filter Cutoff (fc)"
                  value={data.fc}
                  min={Math.round(params.fs * 0.04)}
                  max={Math.round(params.fs * 0.44)}
                  step={Math.max(5, Math.round(params.fs * 0.01))}
                  unit="Hz"
                  onChange={(v) => setParams((p) => ({ ...p, cutoffHz: v }))}
                />
                <SliderControl
                  id="psd-order"
                  label="FIR Filter Order (M)"
                  value={params.filterOrder}
                  min={4}
                  max={60}
                  step={2}
                  unit="taps"
                  onChange={(v) => setParams((p) => ({ ...p, filterOrder: v }))}
                  helper="Higher order creates a sharper stopband roll-off."
                />
              </>
            )}

            <SliderControl
              id="psd-seg"
              label="Welch Segment Length (L)"
              value={params.segmentLength}
              min={32}
              max={512}
              step={32}
              unit="samples"
              onChange={(v) => setParams((p) => ({ ...p, segmentLength: v }))}
              helper={`Averages ${data.psdMain.segmentCount} segments (Δf = ${(params.fs / data.psdMain.nfft).toFixed(1)} Hz)`}
            />

            <SliderControl
              id="psd-overlap"
              label="Welch Overlap"
              value={params.overlapPct}
              min={0}
              max={75}
              step={25}
              unit="%"
              onChange={(v) => setParams((p) => ({ ...p, overlapPct: v }))}
              helper={`noverlap = ${data.psdMain.overlapSamples} samples`}
            />

            <div className="space-y-1.5">
              <label htmlFor="psd-window" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Window Function
              </label>
              <select
                id="psd-window"
                value={params.windowType}
                onChange={(e) => setParams((p) => ({ ...p, windowType: e.target.value as WindowType }))}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="hann">Hann (balanced)</option>
                <option value="hamming">Hamming (speech standard)</option>
                <option value="blackman">Blackman (lowest sidelobes)</option>
                <option value="rectangular">Rectangular (highest leakage)</option>
              </select>
            </div>
          </div>
        </aside>

        {/* 4-Panel Visualization Grid */}
        <div className="xl:col-span-9 space-y-4">
          {/* Numerical Results */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Time-Domain Power E{x²}"
              value={data.statsMain.power.toFixed(3)}
              unit="V²"
              sublabel={data.statsBefore ? `Before LPF: ${data.statsBefore.power.toFixed(3)} V²` : `Variance σ̂² = ${data.statsMain.variance.toFixed(3)}`}
              tone="accent"
            />
            <MetricTile
              label="Integrated Welch Power"
              value={data.psdMain.avgPower.toFixed(3)}
              unit="V²"
              sublabel="∫ PSD(f) df (Parseval)"
              tone="positive"
            />
            <MetricTile
              label={params.scenario === 'filtered' ? 'Power Remaining' : 'Flat White Density'}
              value={
                params.scenario === 'filtered'
                  ? `${data.powerRetentionPct.toFixed(1)}%`
                  : ((2 * params.variance) / params.fs).toFixed(5)
              }
              unit={params.scenario === 'filtered' ? '' : 'V²/Hz'}
              sublabel={
                params.scenario === 'filtered'
                  ? `Attenuated ${(100 - data.powerRetentionPct).toFixed(1)}%`
                  : `2σ²/fs at fs = ${params.fs} Hz`
              }
            />
            <MetricTile
              label="Spectral Resolution (Δf)"
              value={(params.fs / data.psdMain.nfft).toFixed(2)}
              unit="Hz"
              sublabel={`${data.psdMain.segmentCount} segments · NFFT=${data.psdMain.nfft}`}
            />
          </div>

          {/* Primary PSD Graph */}
          <SignalChart
            title={
              params.scenario === 'filtered'
                ? '3. Power Spectral Density — Before vs. After Low-Pass Filtering'
                : '3. Power Spectral Density (Welch’s Method)'
            }
            subtitle={
              params.scenario === 'filtered'
                ? `${data.filterLabel} · High-frequency power drops while passband noise persists`
                : `One-sided Welch estimate averaged over ${data.psdMain.segmentCount} Hann-windowed segments`
            }
            xLabel="Frequency (Hz)"
            yLabel={params.scaleDb ? 'PSD (dB/Hz)' : 'PSD (V²/Hz)'}
            height={285}
            precision={params.scaleDb ? 2 : 5}
            xUnit="Hz"
            yUnit={params.scaleDb ? 'dB/Hz' : 'V²/Hz'}
            showZeroLine={!params.scaleDb}
            testId="chart-psd-main"
            series={[
              ...(data.psdBefore && data.psdBeforeY
                ? [
                    {
                      id: 'psd-before',
                      label: params.scenario === 'compare' ? 'White Noise (a=0)' : 'Before Filtering (White)',
                      x: data.psdBefore.frequencies,
                      y: data.psdBeforeY,
                      color: SIGNAL_COLORS.psdBefore,
                      strokeWidth: 1.4,
                      opacity: 0.78,
                    },
                  ]
                : []),
              ...(data.psdAudioFilt && data.psdAudioFiltY
                ? [
                    {
                      id: 'psd-audio-filt',
                      label: 'Filtered Audio ŷ[n]',
                      x: data.psdAudioFilt.frequencies,
                      y: data.psdAudioFiltY,
                      color: SIGNAL_COLORS.filtered,
                      strokeWidth: 1.8,
                    },
                  ]
                : []),
              ...(data.psdMidAr && data.psdMidArY
                ? [
                    {
                      id: 'psd-midar',
                      label: params.scenario === 'audio' ? 'Matched White Noise' : 'AR(1) (a=0.45)',
                      x: data.psdMidAr.frequencies,
                      y: data.psdMidArY,
                      color: SIGNAL_COLORS.received,
                      strokeWidth: 1.6,
                    },
                  ]
                : []),
              {
                id: 'psd-main',
                label:
                  params.scenario === 'filtered'
                    ? 'After LPF (Welch)'
                    : params.scenario === 'compare' || params.scenario === 'ar1'
                      ? `AR(1) (a=${params.arCoeff.toFixed(2)})`
                      : 'Welch PSD Estimate',
                x: data.psdMain.frequencies,
                y: data.psdMainY,
                color: SIGNAL_COLORS.psdAfter,
                type: params.scaleDb ? 'line' : 'area',
                strokeWidth: 2,
              },
              {
                id: 'psd-theo',
                label: 'Theoretical (Wiener–Khinchin)',
                x: data.psdMain.frequencies,
                y: data.theoPsdY,
                color: SIGNAL_COLORS.noise,
                dashed: true,
                strokeWidth: 1.5,
              },
            ]}
            markers={
              params.scenario === 'filtered'
                ? [{ x: data.fc, label: `fc=${data.fc} Hz`, color: SIGNAL_COLORS.filtered, dashed: true }]
                : []
            }
          />

          {/* Panels 1 & 2: Time Domain & Autocorrelation */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="1. Time-Domain Waveform"
              subtitle={`First ${data.nAxis.length} samples of realization (seed ${params.seed})`}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={230}
              precision={3}
              testId="chart-psd-time"
              series={[
                ...(data.secondaryView
                  ? [
                      {
                        id: 'time-before',
                        label: 'Unfiltered White',
                        x: data.nAxis,
                        y: data.secondaryView,
                        color: SIGNAL_COLORS.psdBefore,
                        strokeWidth: 1.1,
                        opacity: 0.45,
                      },
                    ]
                  : []),
                {
                  id: 'time-main',
                  label: params.scenario === 'filtered' ? 'Filtered Output' : 'Signal x[n]',
                  x: data.nAxis,
                  y: data.primaryView,
                  color: params.scenario === 'filtered' ? SIGNAL_COLORS.filtered : SIGNAL_COLORS.original,
                  strokeWidth: 1.7,
                },
              ]}
            />

            <SignalChart
              title="2. Autocorrelation Rxx[k]"
              subtitle="Notice how spectral shaping reshapes lag correlation (Wiener–Khinchin dual)"
              xLabel="Lag k (samples)"
              yLabel="Rxx[k]"
              height={230}
              precision={3}
              testId="chart-psd-rxx"
              series={[
                ...(data.rxxBefore
                  ? [
                      {
                        id: 'rxx-before',
                        label: 'Before LPF',
                        x: data.rxxBefore.lags,
                        y: data.rxxBefore.values,
                        color: SIGNAL_COLORS.psdBefore,
                        dashed: true,
                        strokeWidth: 1.25,
                        opacity: 0.7,
                      },
                    ]
                  : []),
                {
                  id: 'rxx-main',
                  label: params.scenario === 'filtered' ? 'After LPF' : 'Estimated Rxx[k]',
                  x: data.rxxMain.lags,
                  y: data.rxxMain.values,
                  color: SIGNAL_COLORS.correlation,
                  type: 'stem',
                },
                ...(data.rxxTheo
                  ? [
                      {
                        id: 'rxx-theo',
                        label: 'Theoretical',
                        x: data.rxxMain.lags,
                        y: data.rxxTheo,
                        color: SIGNAL_COLORS.noise,
                        dashed: true,
                        strokeWidth: 1.4,
                      },
                    ]
                  : []),
              ]}
            />
          </div>

          <InsightCallout title="Interpretation">
            {params.scenario === 'white' && (
              <p>
                White noise spreads its energy evenly from 0 Hz up to the Nyquist frequency ({params.fs / 2} Hz). The Welch estimate fluctuates around the theoretical flat line <span className="font-mono">2σ²/fs = {((2 * params.variance) / params.fs).toFixed(5)} V²/Hz</span>. Decreasing the Welch segment length averages more segments, making the curve flatter.
              </p>
            )}
            {(params.scenario === 'ar1' || params.scenario === 'compare') && (
              <p>
                Correlated AR(1) noise acts like a single-pole recursive filter applied to white noise. Positive <span className="font-mono">a = {params.arCoeff.toFixed(2)}</span> concentrates energy at low frequencies; negative <span className="font-mono">a</span> concentrates energy near the Nyquist frequency. Compare the Welch curve directly against the flat white noise floor (<span className="font-mono">a = 0</span>) and <span className="font-mono">a = 0.45</span>.
              </p>
            )}
            {params.scenario === 'filtered' && (
              <p>
                The low-pass filter removes approximately <strong>{(100 - data.powerRetentionPct).toFixed(1)}%</strong> of the noise power (mostly above <span className="font-mono">{data.fc} Hz</span>). However, noise inside the passband remains, and the output autocorrelation widens around lag 0—filtering redistributes spectral power rather than eliminating all noise.
              </p>
            )}
          </InsightCallout>

          {/* Spectral Peak Inspector & Band Power Integrator */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Top Spectral Peaks (Welch PSD)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="text-left py-1.5 font-sans font-medium">Rank</th>
                      <th className="text-right py-1.5 font-medium">Frequency</th>
                      <th className="text-right py-1.5 font-medium">PSD (dB/Hz)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {data.topPeaks.map((pk, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 font-sans text-slate-600 dark:text-slate-400">#{idx + 1}</td>
                        <td className="py-1.5 text-right">{pk.frequencyHz.toFixed(1)} Hz</td>
                        <td className="py-1.5 text-right">{pk.psdDb.toFixed(2)} dB/Hz</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Frequency Band Power Integrator
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <SliderControl
                  id="band-low"
                  label="Low Band Edge"
                  value={params.bandLowHz}
                  min={0}
                  max={Math.floor(data.effectiveFs / 2 - 50)}
                  step={25}
                  unit="Hz"
                  onChange={(v) => setParams((p) => ({ ...p, bandLowHz: Math.min(v, p.bandHighHz - 25) }))}
                />
                <SliderControl
                  id="band-high"
                  label="High Band Edge"
                  value={Math.min(Math.floor(data.effectiveFs / 2), params.bandHighHz)}
                  min={50}
                  max={Math.floor(data.effectiveFs / 2)}
                  step={25}
                  unit="Hz"
                  onChange={(v) => setParams((p) => ({ ...p, bandHighHz: Math.max(v, p.bandLowHz + 25) }))}
                />
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200">
                Band power: <strong>{data.bandInfo.bandPower.toExponential(3)} V²</strong> ({data.bandInfo.fractionPct.toFixed(1)}% of total integrated power)
              </div>
            </div>
          </div>

          <TeachingSection
            testing="How signal power distributes across frequency for white noise, correlated AR(1) processes, filtered noise, and real uploaded audio using Welch's averaged periodogram."
            concept="Power Spectral Density, Welch's Method, Window Leakage & Wiener–Khinchin Theorem"
            equation="S_X(e^jω) ⇔ R_X[k]   |   S_Y(f) = |H(f)|² · S_X(f)"
            graphRepresents="One-sided PSD versus frequency (Hz) on a consistent axis, paired with time-domain waveform and autocorrelation dual."
            expectedObservation="Ideal white noise is flat at 2σ²/fs. AR(1) noise slopes toward low (a > 0) or high (a < 0) frequencies. Real audio shows concentrated formant/harmonic peaks."
            actualInterpretation={`Top spectral peak is at ${(data.topPeaks[0]?.frequencyHz ?? 0).toFixed(1)} Hz (${(data.topPeaks[0]?.psdDb ?? -100).toFixed(1)} dB/Hz) using ${params.windowType} windowing (${data.psdMain.segmentCount} segments, Δf = ${(data.effectiveFs / data.psdMain.nfft).toFixed(2)} Hz).`}
            application="Spectrum monitoring, receiver noise-floor measurement, interference hunting, and designing matched digital filters."
          />

          <ColabCodePanel
            title="Investigation 4: Power Spectral Density (scipy.signal.welch)"
            code={buildColabInv4({
              fs: params.fs,
              n: params.length,
              a: params.arCoeff,
              variance: params.variance,
              segLen: params.segmentLength,
              overlapPct: params.overlapPct,
              seed: params.seed,
            })}
          />
        </div>
      </div>
    </section>
  );
};
