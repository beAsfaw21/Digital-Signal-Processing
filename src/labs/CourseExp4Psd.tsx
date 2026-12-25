import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { SignalChart } from '../components/SignalChart';
import { ColabCodePanel, MetricTile, SliderControl } from '../components/LabUI';
import { ExperimentGuide } from '../components/ExperimentGuide';
import { SIGNAL_COLORS } from '../components/signalColors';
import { AnimationControlsBar, usePlaybackAnimation } from '../components/AnimationControls';
import { computePaddedBounds, progressToCount, slicePrefix } from '../dsp/animation';
import { generateAR1Stationary, subtractMean } from '../dsp/radarMath';
import {
  computeStats,
  theoreticalAR1PSD,
  theoreticalWhitePSD,
  welchPSD,
} from '../dsp/math';
import { EXP4_COLAB_CODE } from '../dsp/colabSnippets';

const FS_OPTIONS = [500, 1000, 2000] as const;
const NPERSEG_OPTIONS = [128, 256, 512, 1024] as const;
const OVERLAP_OPTIONS = [0, 0.25, 0.5, 0.75] as const;

const DEFAULTS = {
  fs: 1000,
  nperseg: 1024,
  overlap: 0.5,
  length: 12000,
  arCoeff: 0.9,
  noiseVar: 1.0,
  scale: 'db' as 'linear' | 'db',
  showTheory: true,
  seed: 9,
};

export const CourseExp4Psd: React.FC = () => {
  const [fs, setFs] = useState(DEFAULTS.fs);
  const [nperseg, setNperseg] = useState(DEFAULTS.nperseg);
  const [overlap, setOverlap] = useState(DEFAULTS.overlap);
  const [length, setLength] = useState(DEFAULTS.length);
  const [arCoeff, setArCoeff] = useState(DEFAULTS.arCoeff);
  const [noiseVar, setNoiseVar] = useState(DEFAULTS.noiseVar);
  const [scale, setScale] = useState<'linear' | 'db'>(DEFAULTS.scale);
  const [showTheory, setShowTheory] = useState(DEFAULTS.showTheory);
  const [seed, setSeed] = useState(DEFAULTS.seed);

  const data = useMemo(() => {
    const white = subtractMean(generateAR1Stationary(length, 0.0, noiseVar, seed, 500));
    const arMid = subtractMean(generateAR1Stationary(length, 0.5, noiseVar, seed, 500));
    const arAdj = subtractMean(generateAR1Stationary(length, arCoeff, noiseVar, seed, 500));

    const wWhite = welchPSD(white, fs, nperseg, overlap, 'hann');
    const wMid = welchPSD(arMid, fs, nperseg, overlap, 'hann');
    const wAdj = welchPSD(arAdj, fs, nperseg, overlap, 'hann');

    const toDb = (vals: number[]) => vals.map((v) => 10 * Math.log10(Math.max(1e-12, v)));
    const theoWhiteLin = theoreticalWhitePSD(wWhite.frequencies, noiseVar, fs);
    const theoAdjLin = theoreticalAR1PSD(wAdj.frequencies, arCoeff, noiseVar, fs);

    const whiteVar = computeStats(white).variance;
    const midVar = computeStats(arMid).variance;
    const adjVar = computeStats(arAdj).variance;

    return {
      freqs: wWhite.frequencies,
      whiteY: scale === 'db' ? wWhite.psdDb : wWhite.psd,
      midY: scale === 'db' ? wMid.psdDb : wMid.psd,
      adjY: scale === 'db' ? wAdj.psdDb : wAdj.psd,
      theoWhiteY: scale === 'db' ? toDb(theoWhiteLin) : theoWhiteLin,
      theoAdjY: scale === 'db' ? toDb(theoAdjLin) : theoAdjLin,
      segmentCount: wAdj.segmentCount,
      overlapSamples: wAdj.overlapSamples,
      df: fs / wAdj.nfft,
      rows: [
        {
          label: 'White noise (a = 0.0)',
          timeVar: whiteVar,
          psdPower: wWhite.avgPower,
          dcPsd: wWhite.psd[0],
          nyqPsd: wWhite.psd[wWhite.psd.length - 1],
        },
        {
          label: 'AR(1) moderate (a = 0.50)',
          timeVar: midVar,
          psdPower: wMid.avgPower,
          dcPsd: wMid.psd[0],
          nyqPsd: wMid.psd[wMid.psd.length - 1],
        },
        {
          label: `AR(1) adjustable (a = ${arCoeff.toFixed(2)})`,
          timeVar: adjVar,
          psdPower: wAdj.avgPower,
          dcPsd: wAdj.psd[0],
          nyqPsd: wAdj.psd[wAdj.psd.length - 1],
        },
      ],
    };
  }, [fs, nperseg, overlap, length, arCoeff, noiseVar, scale, seed]);

  const anim = usePlaybackAnimation({
    durationSec: 6,
    resetKey: `${fs}-${nperseg}-${overlap}-${length}-${arCoeff}-${noiseVar}-${scale}-${seed}`,
    defaultMode: 'static',
  });

  const bounds = useMemo(() => {
    const xDom: [number, number] = [0, fs / 2];
    const yArrays: ReadonlyArray<ReadonlyArray<number>> = [
      data.whiteY,
      data.midY,
      data.adjY,
      ...(showTheory ? [data.theoWhiteY, data.theoAdjY] : []),
    ];
    return {
      xDomain: xDom,
      yDomain: computePaddedBounds(yArrays, { includeZero: scale === 'linear' }),
    };
  }, [data, fs, scale, showTheory]);

  const isAnim = anim.mode === 'animation';
  const visibleBins = isAnim
    ? progressToCount(anim.progress, data.freqs.length, 1)
    : data.freqs.length;
  const plotFreqs = isAnim ? slicePrefix(data.freqs, visibleBins) : data.freqs;
  const plotWhiteY = isAnim ? slicePrefix(data.whiteY, visibleBins) : data.whiteY;
  const plotMidY = isAnim ? slicePrefix(data.midY, visibleBins) : data.midY;
  const plotAdjY = isAnim ? slicePrefix(data.adjY, visibleBins) : data.adjY;
  const currentFreq = plotFreqs[plotFreqs.length - 1] ?? 0;
  const animCursor = isAnim
    ? { x: currentFreq, label: `${currentFreq.toFixed(0)} Hz` }
    : null;

  const handleReset = () => {
    setFs(DEFAULTS.fs);
    setNperseg(DEFAULTS.nperseg);
    setOverlap(DEFAULTS.overlap);
    setLength(DEFAULTS.length);
    setArCoeff(DEFAULTS.arCoeff);
    setNoiseVar(DEFAULTS.noiseVar);
    setScale(DEFAULTS.scale);
    setShowTheory(DEFAULTS.showTheory);
    setSeed(DEFAULTS.seed);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Experiment 4 · Chapter 9 Sections 9.34–9.39 &amp; 9.47
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Power Spectral Density (Welch Method)
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Estimate how average power is distributed across frequency (Hz) for white noise and
            the correlated AR(1) signals from Experiment 3, using Welch&apos;s averaged periodogram.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            New Realization
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-6 items-start">
        <aside className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Sampling Frequency fs
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              {FS_OPTIONS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setFs(v)}
                  className={`py-1.5 text-xs font-mono font-semibold rounded-md cursor-pointer ${
                    fs === v
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {v} Hz
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Segment Length (nperseg)
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              {NPERSEG_OPTIONS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setNperseg(v)}
                  className={`py-1.5 text-xs font-mono font-semibold rounded-md cursor-pointer ${
                    nperseg === v
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Segment Overlap
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              {OVERLAP_OPTIONS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setOverlap(v)}
                  className={`py-1.5 text-xs font-mono font-semibold rounded-md cursor-pointer ${
                    overlap === v
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {Math.round(v * 100)}%
                </button>
              ))}
            </div>
          </div>

          <SliderControl
            id="exp4-a"
            label="AR(1) coefficient a"
            value={arCoeff}
            min={0.1}
            max={0.95}
            step={0.05}
            format={(v) => v.toFixed(2)}
            onChange={setArCoeff}
          />
          <SliderControl
            id="exp4-var"
            label="Innovation variance σ_w²"
            value={noiseVar}
            min={0.25}
            max={3.0}
            step={0.25}
            format={(v) => v.toFixed(2)}
            onChange={setNoiseVar}
          />
          <SliderControl
            id="exp4-length"
            label="Signal length N"
            value={length}
            min={4000}
            max={12000}
            step={2000}
            onChange={setLength}
          />

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              {(['db', 'linear'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setScale(opt)}
                  className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    scale === opt
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {opt === 'db' ? 'Log (dB/Hz)' : 'Linear (V²/Hz)'}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={showTheory}
                onChange={(e) => setShowTheory(e.target.checked)}
                className="accent-sky-600"
              />
              Overlay theoretical Wiener–Khinchin PSD
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-400 space-y-1">
            <div>window = &quot;hann&quot; · detrend = &quot;constant&quot;</div>
            <div>scaling = &quot;density&quot; (one-sided V²/Hz)</div>
            <div>
              noverlap = {data.overlapSamples} · segments = {data.segmentCount}
            </div>
            <div>Δf = {data.df.toFixed(2)} Hz/bin</div>
          </div>
        </aside>

        <div className="space-y-4 min-w-0">
          <AnimationControlsBar
            mode={anim.mode}
            onModeChange={anim.setMode}
            isPlaying={anim.isPlaying}
            onTogglePlay={anim.togglePlay}
            onReset={anim.reset}
            speed={anim.speed}
            onSpeedChange={anim.setSpeed}
            progress={anim.progress}
            onSeek={anim.seek}
            completed={anim.completed}
            positionLabel={`f = ${currentFreq.toFixed(1)} / ${(fs / 2).toFixed(0)} Hz`}
            helperText="Dashed theory stays visible as reference"
            testIdPrefix="exp4"
          />

          <SignalChart
            testId="exp4-psd-chart"
            title="Estimated Power Spectral Density — Welch Method"
            subtitle={`fs = ${fs} Hz · nperseg = ${nperseg} · overlap = ${Math.round(overlap * 100)}% (${data.overlapSamples} samples) · Hann window`}
            xLabel="Frequency (Hz)"
            yLabel={scale === 'db' ? 'PSD (dB/Hz)' : 'PSD (V²/Hz)'}
            xUnit="Hz"
            yUnit={scale === 'db' ? 'dB/Hz' : 'V²/Hz'}
            xDomain={bounds.xDomain}
            yDomain={bounds.yDomain}
            cursor={animCursor}
            height={300}
            showZeroLine={false}
            series={[
              {
                id: 'white',
                label: 'White (a = 0.0)',
                x: plotFreqs,
                y: plotWhiteY,
                color: SIGNAL_COLORS.whiteRef,
                strokeWidth: 1.5,
              },
              {
                id: 'arMid',
                label: 'AR(1) (a = 0.50)',
                x: plotFreqs,
                y: plotMidY,
                color: SIGNAL_COLORS.arMid,
                strokeWidth: 1.6,
              },
              {
                id: 'arAdj',
                label: `AR(1) (a = ${arCoeff.toFixed(2)})`,
                x: plotFreqs,
                y: plotAdjY,
                color: SIGNAL_COLORS.arHigh,
                strokeWidth: 1.9,
              },
              ...(showTheory
                ? [
                    {
                      id: 'theoWhite',
                      label: 'White theory',
                      x: data.freqs,
                      y: data.theoWhiteY,
                      color: SIGNAL_COLORS.theory,
                      dashed: true,
                      strokeWidth: 1.35,
                      opacity: 0.85,
                    },
                    {
                      id: 'theoAdj',
                      label: `AR(${arCoeff.toFixed(2)}) theory`,
                      x: data.freqs,
                      y: data.theoAdjY,
                      color: SIGNAL_COLORS.arHigh,
                      dashed: true,
                      strokeWidth: 1.5,
                      opacity: 0.85,
                    },
                  ]
                : []),
            ]}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile
              label="Frequency Resolution Δf"
              value={data.df.toFixed(2)}
              unit="Hz"
              sublabel={`fs=${fs} / nperseg=${nperseg}`}
            />
            <MetricTile
              label="Averaged Segments"
              value={String(data.segmentCount)}
              sublabel={`${Math.round(overlap * 100)}% overlap`}
            />
            <MetricTile
              label="White Power (Time vs PSD)"
              value={data.rows[0].timeVar.toFixed(3)}
              sublabel={`∫PSD df = ${data.rows[0].psdPower.toFixed(3)}`}
            />
            <MetricTile
              label={`AR(${arCoeff.toFixed(2)}) Power`}
              value={data.rows[2].timeVar.toFixed(3)}
              sublabel={`∫PSD df = ${data.rows[2].psdPower.toFixed(3)}`}
            />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Time-Domain Variance vs Integrated PSD Power
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-semibold">Process</th>
                    <th className="py-2.5 px-3 font-semibold">Time Variance s²</th>
                    <th className="py-2.5 px-3 font-semibold">∫ PSD(f) df</th>
                    <th className="py-2.5 px-3 font-semibold">Low-freq PSD (0 Hz)</th>
                    <th className="py-2.5 px-4 font-semibold">Nyquist PSD ({fs / 2} Hz)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {data.rows.map((r) => (
                    <tr key={r.label}>
                      <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-slate-100">
                        {r.label}
                      </td>
                      <td className="py-2.5 px-3">{r.timeVar.toFixed(4)}</td>
                      <td className="py-2.5 px-3">{r.psdPower.toFixed(4)}</td>
                      <td className="py-2.5 px-3">{r.dcPsd.toExponential(2)}</td>
                      <td className="py-2.5 px-4">{r.nyqPsd.toExponential(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ExperimentGuide
            objective="Estimate the Power Spectral Density (PSD) of white noise and correlated AR(1) signals using Welch's method and connect frequency-domain shape to Experiment 3's autocorrelation."
            theory="By the Wiener–Khinchin theorem, the PSD S_X(e^{jω}) is the DTFT of the autocorrelation R_X[k]. Ideal white noise has an impulse autocorrelation σ_w²δ[k], yielding a flat PSD across 0 to fs/2. A positive AR(1) process decays slowly in time, concentrating power at low frequencies."
            equation="S_X(e^{jω}) = Σ_{k=−∞}^{∞} R_X[k] e^{−jωk}     |     AR(1): S_X(e^{jω}) = σ_w² / (1 + a² − 2a·cos(ω))"
            equationCaption={`Consistent one-sided frequency axis in Hz (0 to ${fs / 2} Hz). Area under linear PSD approximates total signal variance.`}
            controlsDescription="Change sampling rate fs, Welch segment length nperseg, overlap fraction, AR(1) coefficient a, innovation variance, and linear vs dB/Hz display scale."
            graphDescription="Blue: white noise (a = 0.0). Teal: AR(1) a = 0.50. Purple: adjustable AR(1). Dashed curves show exact theoretical Wiener–Khinchin PSDs."
            expectedObservation="White noise stays approximately flat across the entire frequency band with small finite-data ripples. Higher a pushes more energy into low frequencies and attenuates frequencies near fs/2. Shorter nperseg averages more segments (smoother curve) at the cost of coarser frequency resolution Δf."
            actualResult={`fs=${fs} Hz, nperseg=${nperseg}, overlap=${data.overlapSamples} (${data.segmentCount} segs) | White ∫PSD=${data.rows[0].psdPower.toFixed(3)} vs var=${data.rows[0].timeVar.toFixed(3)} | AR(${arCoeff.toFixed(2)}) ∫PSD=${data.rows[2].psdPower.toFixed(3)} vs var=${data.rows[2].timeVar.toFixed(3)}`}
            interpretation="Welch's method reduces variance of finite-data spectra by averaging overlapping windowed segments. Time-domain variance matches the integrated area under the linear PSD, confirming energy conservation."
          />

          <ColabCodePanel title="Experiment 4 (Welch Power Spectral Density)" code={EXP4_COLAB_CODE} />
        </div>
      </div>
    </div>
  );
};
