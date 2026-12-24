import React, { useEffect, useMemo, useState } from 'react';
import {
  generateAR1,
  generateGaussianWhite,
  generateUniformRange,
  generateUniformWhite,
  uniformRangeTheory,
} from '../dsp/prng';
import {
  autocorrelation,
  computeHistogram,
  computeStats,
  gaussianPDF,
  theoreticalWhitePSD,
  uniformPDF,
  welchPSD,
} from '../dsp/math';
import { buildColabInv2 } from '../dsp/colabSnippets';
import { SignalChart } from '../components/SignalChart';
import { SIGNAL_COLORS } from '../components/signalColors';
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

type DistTab = 'distributions' | 'audio-compare' | 'gaussian-white';
type NoiseScenario = 'gauss-white' | 'uniform-white' | 'gauss-corr' | 'nongauss-corr';

const DEFAULT_DIST = {
  sampleSize: 1000 as 100 | 1000 | 10000,
  gaussMean: 0.0,
  gaussVar: 1.5,
  uLow: -2.0,
  uHigh: 2.0,
  seed: 42,
  gwScenario: 'uniform-white' as NoiseScenario,
  arCoeff: 0.8,
};

const GW_META: Record<NoiseScenario, { title: string; dist: string; spec: string; note: string }> = {
  'gauss-white': {
    title: 'Gaussian White Noise',
    dist: 'Gaussian (Bell Curve)',
    spec: 'White (Flat PSD)',
    note: 'Independent N(0,1) samples: bell-shaped histogram and flat PSD with Rxx[k] ≈ 0 for k ≠ 0.',
  },
  'uniform-white': {
    title: 'Uniform White Noise',
    dist: 'Uniform (Flat Box)',
    spec: 'White (Flat PSD)',
    note: 'Flat rectangular histogram between ±√3, yet uncorrelated sample-to-sample—proving "white" does not require Gaussian!',
  },
  'gauss-corr': {
    title: 'Gaussian Correlated Noise',
    dist: 'Gaussian (Bell Curve)',
    spec: 'Colored (Low-Pass)',
    note: 'AR(1) with Gaussian innovation preserves the bell-curve PDF while creating lag correlation and a sloped PSD.',
  },
  'nongauss-corr': {
    title: 'Non-Gaussian Correlated Noise',
    dist: 'Laplace (Heavy-Tail)',
    spec: 'Colored (Low-Pass)',
    note: 'AR(1) with Laplace innovation produces a sharply peaked heavy-tailed PDF and correlated samples.',
  },
};

export const DistributionsLab: React.FC = () => {
  const { recording, activeSamples, mixedAudio, setExp2Snapshot } = useAudioLab();
  const [tab, setTab] = useState<DistTab>('distributions');
  const [mode, setMode] = useState<LearningMode>('experiment');
  const [params, setParams] = useState(DEFAULT_DIST);

  const handleReset = () => setParams(DEFAULT_DIST);
  const handleNewRealization = () =>
    setParams((p) => ({ ...p, seed: ((p.seed * 1664525 + 1013904223) % 9999) + 1 }));

  const safeLow = Math.min(params.uLow, params.uHigh - 0.5);
  const safeHigh = Math.max(params.uHigh, safeLow + 0.5);

  const data = useMemo(() => {
    const { sampleSize, gaussMean, gaussVar, seed } = params;
    const gFull = generateGaussianWhite(10000, gaussVar, seed, gaussMean);
    const uFull = generateUniformRange(10000, safeLow, safeHigh, seed);
    const uTheo = uniformRangeTheory(safeLow, safeHigh);

    const gActive = gFull.slice(0, sampleSize);
    const uActive = uFull.slice(0, sampleSize);
    const gStats = computeStats(gActive);
    const uStats = computeStats(uActive);

    const numBins = sampleSize === 100 ? 14 : sampleSize === 1000 ? 24 : 34;
    const gHist = computeHistogram(gActive, numBins);
    const uHist = computeHistogram(uActive, numBins);

    // Smooth theoretical PDF curves
    const gMin = Math.min(gHist.centers[0] - gHist.binWidth, gaussMean - 3.5 * Math.sqrt(gaussVar));
    const gMax = Math.max(
      gHist.centers[gHist.centers.length - 1] + gHist.binWidth,
      gaussMean + 3.5 * Math.sqrt(gaussVar)
    );
    const gPdfX: number[] = [];
    const gPdfY: number[] = [];
    for (let i = 0; i <= 90; i++) {
      const x = gMin + (i / 90) * (gMax - gMin);
      gPdfX.push(x);
      gPdfY.push(gaussianPDF(x, gaussMean, gaussVar));
    }

    const uPad = (safeHigh - safeLow) * 0.2;
    const uPdfX: number[] = [];
    const uPdfY: number[] = [];
    const uHeight = 1 / Math.max(1e-6, safeHigh - safeLow);
    for (let i = 0; i <= 100; i++) {
      const x = safeLow - uPad + (i / 100) * (safeHigh - safeLow + 2 * uPad);
      uPdfX.push(x);
      uPdfY.push(x >= safeLow && x <= safeHigh ? uHeight : 0);
    }

    // Convergence comparison across 100, 1000, 10000
    const convergenceRows = ([100, 1000, 10000] as const).map((n) => {
      const gs = computeStats(gFull.slice(0, n));
      const us = computeStats(uFull.slice(0, n));
      return {
        n,
        gMean: gs.mean,
        gVar: gs.variance,
        gMeanErr: Math.abs(gs.mean - gaussMean),
        gVarErr: Math.abs(gs.variance - gaussVar),
        uMean: us.mean,
        uVar: us.variance,
        uMeanErr: Math.abs(us.mean - uTheo.mean),
        uVarErr: Math.abs(us.variance - uTheo.variance),
      };
    });

    return {
      gStats,
      uStats,
      uTheo,
      gHist,
      uHist,
      gPdfX,
      gPdfY,
      uPdfX,
      uPdfY,
      convergenceRows,
    };
  }, [params, safeLow, safeHigh]);

  // Real audio vs artificial noise distributions (NO false Gaussian curve on real audio!)
  const audioCompareData = useMemo(() => {
    const n = Math.min(activeSamples.length, 10000);
    const audioSlice = Array.from(activeSamples.subarray(0, n));
    const noisySlice = Array.from(mixedAudio.noisy.subarray(0, n));
    const aStats = computeStats(audioSlice);
    const nStats = computeStats(noisySlice);
    const matchVar = Math.max(0.001, aStats.variance);
    const gNoise = generateGaussianWhite(n, matchVar, params.seed, 0);
    const uNoise = generateUniformWhite(n, matchVar, params.seed, 0);
    const gStats = computeStats(gNoise);
    const uStats = computeStats(uNoise);

    return {
      n,
      aStats,
      nStats,
      gStats,
      uStats,
      aHist: computeHistogram(audioSlice, 28),
      noisyHist: computeHistogram(noisySlice, 28),
      gHist: computeHistogram(gNoise, 28),
      uHist: computeHistogram(uNoise, 28),
    };
  }, [activeSamples, mixedAudio.noisy, params.seed]);

  useEffect(() => {
    setExp2Snapshot({
      sourceLabel: tab === 'audio-compare' ? recording.name : 'Generated Gaussian N(μ, σ²)',
      n: tab === 'audio-compare' ? audioCompareData.n : params.sampleSize,
      mean: tab === 'audio-compare' ? audioCompareData.aStats.mean : data.gStats.mean,
      variance: tab === 'audio-compare' ? audioCompareData.aStats.variance : data.gStats.variance,
      stdDev: tab === 'audio-compare' ? audioCompareData.aStats.stdDev : data.gStats.stdDev,
      rms: tab === 'audio-compare' ? audioCompareData.aStats.rms : data.gStats.rms,
      power: tab === 'audio-compare' ? audioCompareData.aStats.power : data.gStats.power,
    });
  }, [tab, recording.name, audioCompareData, params.sampleSize, data.gStats, setExp2Snapshot]);

  const gwData = useMemo(() => {
    const n = 2048;
    const fs = 1000;
    const arInnov = Math.max(0.05, 1 - params.arCoeff * params.arCoeff);
    const sig =
      params.gwScenario === 'gauss-white'
        ? generateGaussianWhite(n, 1.0, params.seed)
        : params.gwScenario === 'uniform-white'
          ? generateUniformWhite(n, 1.0, params.seed)
          : params.gwScenario === 'gauss-corr'
            ? generateAR1(n, params.arCoeff, arInnov, params.seed, 'gaussian')
            : generateAR1(n, params.arCoeff, arInnov, params.seed, 'laplace');
    const stats = computeStats(sig);
    const hist = computeHistogram(sig, 28);
    const rxx = autocorrelation(sig, 20, 'normalized');
    const psd = welchPSD(sig, fs, 128, 0.5);
    const flatTheo = theoreticalWhitePSD(psd.frequencies, stats.variance, fs);

    const pdfX: number[] = [];
    const pdfGauss: number[] = [];
    const pdfUnif: number[] = [];
    const x0 = hist.centers[0] - hist.binWidth;
    const x1 = hist.centers[hist.centers.length - 1] + hist.binWidth;
    for (let i = 0; i <= 80; i++) {
      const xv = x0 + (i / 80) * (x1 - x0);
      pdfX.push(xv);
      pdfGauss.push(gaussianPDF(xv, stats.mean, stats.variance));
      pdfUnif.push(uniformPDF(xv, stats.mean, stats.variance));
    }

    return {
      sigView: sig.slice(0, 140),
      nAxis: Array.from({ length: 140 }, (_, i) => i),
      stats,
      hist,
      pdfX,
      pdfGauss,
      pdfUnif,
      rxx,
      psd,
      flatTheo,
    };
  }, [params.gwScenario, params.arCoeff, params.seed]);

  const colabCode = useMemo(
    () =>
      buildColabInv2({
        n: params.sampleSize,
        gaussMean: params.gaussMean,
        gaussVar: params.gaussVar,
        uLow: safeLow,
        uHigh: safeHigh,
        seed: params.seed,
      }),
    [params.sampleSize, params.gaussMean, params.gaussVar, safeLow, safeHigh, params.seed]
  );

  return (
    <section className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Investigation 2 · Group 9 Random Signals
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Probability Distributions & Statistical Properties
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl text-balance">
            Compare normalized histograms against theoretical PDFs and verify how unbiased sample mean and variance converge across 100, 1,000, and 10,000 samples.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Investigation 2 view"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 self-start"
        >
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'distributions'}
            onClick={() => setTab('distributions')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'distributions'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            PDFs & Convergence
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'audio-compare'}
            onClick={() => setTab('audio-compare')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'audio-compare'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Audio vs. Noise
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'gaussian-white'}
            onClick={() => setTab('gaussian-white')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'gaussian-white'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Gaussian vs. White
          </button>
        </div>
      </div>

      <ModeSwitcher
        mode={mode}
        onChange={setMode}
        onReset={handleReset}
        onNewRealization={handleNewRealization}
      />

      {tab === 'distributions' && (
        <>
          {mode === 'learn' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Empirical Histograms vs. Theoretical Density Functions
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-4xl">
                Normalizing a histogram so its total bar area equals 1 converts raw counts into an empirical probability density estimate directly comparable to the theoretical PDF curve. With only 100 samples, bars look jagged and sample variance fluctuates noticeably. By 10,000 samples, error falls roughly as <span className="font-mono">1 / √N</span> (10× smaller!).
              </p>
              <EquationBlock
                equation="μ̂ = (1/N) Σ x[n]    |    s² = (1/(N−1)) Σ (x[n] − μ̂)²    |    Var_U = (b − a)² / 12"
                pythonCode="np.mean(x), np.var(x, ddof=1)  # Bessel's correction for unbiased variance"
                caption="Theoretical Gaussian PDF peaks at μ with height 1/√(2πσ²). Theoretical Uniform PDF equals 1/(b−a) inside [a, b] and 0 outside."
              />
            </div>
          )}

          {mode === 'application' && (
            <InsightCallout title="Engineering Application: Measuring Uncertainty & Sensor Noise Characterization">
              <p>
                When calibrating an accelerometer, gyroscope, or voltage ADC on the bench, engineers collect a static baseline capture to estimate the noise floor (unbiased variance <span className="font-mono">s²</span>) and verify whether outliers follow a Gaussian distribution. Collecting 10× fewer samples increases uncertainty on the estimated mean by <span className="font-mono">√10 ≈ 3.16×</span>.
              </p>
            </InsightCallout>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-900 dark:text-white">
                  Sample Size (N)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([100, 1000, 10000] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setParams((p) => ({ ...p, sampleSize: sz }))}
                      className={`py-2 text-xs font-mono font-semibold rounded-md border transition-colors cursor-pointer ${
                        params.sampleSize === sz
                          ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {sz.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
                <SliderControl
                  id="d-gm"
                  label="Gaussian Mean (μ)"
                  value={params.gaussMean}
                  min={-3}
                  max={3}
                  step={0.25}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => setParams((p) => ({ ...p, gaussMean: v }))}
                />
                <SliderControl
                  id="d-gv"
                  label="Gaussian Variance (σ²)"
                  value={params.gaussVar}
                  min={0.25}
                  max={5.0}
                  step={0.25}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => setParams((p) => ({ ...p, gaussVar: v }))}
                />
                <SliderControl
                  id="d-ul"
                  label="Uniform Lower (a)"
                  value={safeLow}
                  min={-5}
                  max={2}
                  step={0.25}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => setParams((p) => ({ ...p, uLow: Math.min(v, p.uHigh - 0.5) }))}
                />
                <SliderControl
                  id="d-uh"
                  label="Uniform Upper (b)"
                  value={safeHigh}
                  min={-2}
                  max={5}
                  step={0.25}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => setParams((p) => ({ ...p, uHigh: Math.max(v, p.uLow + 0.5) }))}
                />
                <SliderControl
                  id="d-seed"
                  label="Random Seed"
                  value={params.seed}
                  min={1}
                  max={999}
                  step={1}
                  onChange={(v) => setParams((p) => ({ ...p, seed: v }))}
                />
              </div>
            </aside>

            <div className="xl:col-span-9 space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <MetricTile
                  label="Gaussian Sample Mean μ̂"
                  value={data.gStats.mean.toFixed(4)}
                  sublabel={`Theory: ${params.gaussMean.toFixed(4)}`}
                  tone="accent"
                />
                <MetricTile
                  label="Gaussian Unbiased Var s²"
                  value={data.gStats.variance.toFixed(4)}
                  sublabel={`Theory: ${params.gaussVar.toFixed(4)}`}
                  tone="positive"
                />
                <MetricTile
                  label="Uniform Sample Mean μ̂"
                  value={data.uStats.mean.toFixed(4)}
                  sublabel={`Theory: ${data.uTheo.mean.toFixed(4)}`}
                />
                <MetricTile
                  label="Uniform Unbiased Var s²"
                  value={data.uStats.variance.toFixed(4)}
                  sublabel={`Theory: ${data.uTheo.variance.toFixed(4)}`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <SignalChart
                  title={`1. Gaussian Normalized Histogram (N = ${params.sampleSize.toLocaleString()})`}
                  subtitle={`Compared against theoretical N(${params.gaussMean.toFixed(2)}, ${params.gaussVar.toFixed(2)}) PDF`}
                  xLabel="Amplitude value"
                  yLabel="Probability Density"
                  height={255}
                  precision={3}
                  testId="chart-dist-gauss"
                  series={[
                    {
                      id: 'ghist',
                      label: 'Normalized Histogram',
                      x: data.gHist.centers,
                      y: data.gHist.density,
                      color: SIGNAL_COLORS.histogram,
                      type: 'bar',
                      barWidth: data.gHist.binWidth * 0.9,
                      opacity: 0.65,
                    },
                    {
                      id: 'gpdf',
                      label: 'Theoretical PDF',
                      x: data.gPdfX,
                      y: data.gPdfY,
                      color: SIGNAL_COLORS.pdfCurve,
                      strokeWidth: 2,
                    },
                  ]}
                />

                <SignalChart
                  title={`2. Uniform Normalized Histogram (N = ${params.sampleSize.toLocaleString()})`}
                  subtitle={`Compared against theoretical U(${safeLow.toFixed(2)}, ${safeHigh.toFixed(2)}) PDF`}
                  xLabel="Amplitude value"
                  yLabel="Probability Density"
                  height={255}
                  precision={3}
                  testId="chart-dist-unif"
                  series={[
                    {
                      id: 'uhist',
                      label: 'Normalized Histogram',
                      x: data.uHist.centers,
                      y: data.uHist.density,
                      color: SIGNAL_COLORS.filtered,
                      type: 'bar',
                      barWidth: data.uHist.binWidth * 0.9,
                      opacity: 0.65,
                    },
                    {
                      id: 'updf',
                      label: 'Theoretical PDF',
                      x: data.uPdfX,
                      y: data.uPdfY,
                      color: SIGNAL_COLORS.pdfCurve,
                      strokeWidth: 2,
                    },
                  ]}
                />
              </div>

              {/* Comparison Table for 100, 1000, 10000 */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                    3. Theoretical vs. Finite-Sample Comparison (Unbiased Variance ddof = 1)
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Same seed stream sliced at N
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="text-left font-medium px-3 py-2">N</th>
                        <th className="text-right font-medium px-3 py-2">Gauss μ̂ (|err|)</th>
                        <th className="text-right font-medium px-3 py-2">Gauss s² (|err|)</th>
                        <th className="text-right font-medium px-3 py-2">Unif μ̂ (|err|)</th>
                        <th className="text-right font-medium px-3 py-2">Unif s² (|err|)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.convergenceRows.map((row) => (
                        <tr
                          key={row.n}
                          onClick={() =>
                            setParams((p) => ({ ...p, sampleSize: row.n as 100 | 1000 | 10000 }))
                          }
                          className={`border-b last:border-b-0 border-slate-100 dark:border-slate-800/70 cursor-pointer transition-colors ${
                            params.sampleSize === row.n
                              ? 'bg-sky-50 dark:bg-sky-950/35 text-sky-900 dark:text-sky-200'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <td className="px-3 py-2 font-semibold">{row.n.toLocaleString()}</td>
                          <td className="px-3 py-2 text-right">
                            {row.gMean.toFixed(4)} ({row.gMeanErr.toFixed(4)})
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.gVar.toFixed(4)} ({row.gVarErr.toFixed(4)})
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.uMean.toFixed(4)} ({row.uMeanErr.toFixed(4)})
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.uVar.toFixed(4)} ({row.uVarErr.toFixed(4)})
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <ColabCodePanel title="Investigation 2: Distributions & Statistics" code={colabCode} />
            </div>
          </div>
        </>
      )}

      {tab === 'gaussian-white' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(Object.keys(GW_META) as NoiseScenario[]).map((k) => {
              const active = params.gwScenario === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setParams((p) => ({ ...p, gwScenario: k }))}
                  className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                    active
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {GW_META[k].title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {GW_META[k].dist} · {GW_META[k].spec}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="1. Time Waveform"
              subtitle={GW_META[params.gwScenario].title}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={220}
              precision={3}
              series={[
                {
                  id: 'gw-t',
                  label: 'x[n]',
                  x: gwData.nAxis,
                  y: gwData.sigView,
                  color: SIGNAL_COLORS.original,
                  strokeWidth: 1.45,
                },
              ]}
            />
            <SignalChart
              title="2. Histogram vs. PDF"
              subtitle="Distribution shape is independent of spectral flatness"
              xLabel="Amplitude"
              yLabel="Density"
              height={220}
              precision={3}
              series={[
                {
                  id: 'gw-h',
                  label: 'Histogram',
                  x: gwData.hist.centers,
                  y: gwData.hist.density,
                  color: SIGNAL_COLORS.histogram,
                  type: 'bar',
                  barWidth: gwData.hist.binWidth * 0.88,
                  opacity: 0.65,
                },
                {
                  id: 'gw-pg',
                  label: 'Gaussian PDF',
                  x: gwData.pdfX,
                  y: gwData.pdfGauss,
                  color: SIGNAL_COLORS.pdfCurve,
                  strokeWidth: 1.8,
                },
                ...(params.gwScenario === 'uniform-white'
                  ? [
                      {
                        id: 'gw-pu',
                        label: 'Uniform PDF',
                        x: gwData.pdfX,
                        y: gwData.pdfUnif,
                        color: SIGNAL_COLORS.filtered,
                        dashed: true,
                        strokeWidth: 1.6,
                      },
                    ]
                  : []),
              ]}
            />
            <SignalChart
              title="3. Normalized Autocorrelation"
              subtitle="White noise collapses to a single lag-0 spike"
              xLabel="Lag k"
              yLabel="ρxx[k]"
              height={220}
              precision={3}
              series={[
                {
                  id: 'gw-r',
                  label: 'ρxx[k]',
                  x: gwData.rxx.lags,
                  y: gwData.rxx.values,
                  color: SIGNAL_COLORS.correlation,
                  type: 'stem',
                },
              ]}
            />
            <SignalChart
              title="4. Power Spectral Density"
              subtitle="Welch PSD compared with flat white noise floor"
              xLabel="Frequency (Hz)"
              yLabel="PSD (V²/Hz)"
              height={220}
              precision={5}
              series={[
                {
                  id: 'gw-p',
                  label: 'Welch PSD',
                  x: gwData.psd.frequencies,
                  y: gwData.psd.psd,
                  color: SIGNAL_COLORS.psdAfter,
                  type: 'area',
                  strokeWidth: 1.8,
                },
                {
                  id: 'gw-f',
                  label: 'Flat Ref',
                  x: gwData.psd.frequencies,
                  y: gwData.flatTheo,
                  color: SIGNAL_COLORS.noise,
                  dashed: true,
                  strokeWidth: 1.4,
                },
              ]}
            />
          </div>

          <InsightCallout title="Key Distinction">
            <p>{GW_META[params.gwScenario].note}</p>
          </InsightCallout>
        </div>
      )}

      {tab === 'audio-compare' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title={`Original Audio — Empirical Distribution (${recording.name})`}
              subtitle={`N = ${audioCompareData.n.toLocaleString()} · No Gaussian PDF assumed for real audio`}
              xLabel="Amplitude"
              yLabel="Empirical Density"
              height={235}
              precision={3}
              series={[
                {
                  id: 'a-hist',
                  label: 'Original Audio',
                  x: audioCompareData.aHist.centers,
                  y: audioCompareData.aHist.density,
                  color: SIGNAL_COLORS.original,
                  type: 'bar',
                  barWidth: audioCompareData.aHist.binWidth * 0.9,
                  opacity: 0.72,
                },
              ]}
            />
            <SignalChart
              title="Noisy Audio — Empirical Distribution (r[n] = s[n] + w[n])"
              subtitle="Adding noise broadens peaks and raises tails"
              xLabel="Amplitude"
              yLabel="Empirical Density"
              height={235}
              precision={3}
              series={[
                {
                  id: 'n-hist',
                  label: 'Noisy Audio',
                  x: audioCompareData.noisyHist.centers,
                  y: audioCompareData.noisyHist.density,
                  color: SIGNAL_COLORS.received,
                  type: 'bar',
                  barWidth: audioCompareData.noisyHist.binWidth * 0.9,
                  opacity: 0.72,
                },
              ]}
            />
            <SignalChart
              title="Matched-Variance Artificial Gaussian Noise"
              subtitle={`σ² = ${audioCompareData.aStats.variance.toFixed(5)} (bell curve)`}
              xLabel="Amplitude"
              yLabel="Density"
              height={225}
              precision={3}
              series={[
                {
                  id: 'g-hist',
                  label: 'Gaussian Noise',
                  x: audioCompareData.gHist.centers,
                  y: audioCompareData.gHist.density,
                  color: SIGNAL_COLORS.noise,
                  type: 'bar',
                  barWidth: audioCompareData.gHist.binWidth * 0.9,
                  opacity: 0.68,
                },
              ]}
            />
            <SignalChart
              title="Matched-Variance Artificial Uniform Noise"
              subtitle={`σ² = ${audioCompareData.aStats.variance.toFixed(5)} (flat rectangular box)`}
              xLabel="Amplitude"
              yLabel="Density"
              height={225}
              precision={3}
              series={[
                {
                  id: 'u-hist',
                  label: 'Uniform Noise',
                  x: audioCompareData.uHist.centers,
                  y: audioCompareData.uHist.density,
                  color: SIGNAL_COLORS.filtered,
                  type: 'bar',
                  barWidth: audioCompareData.uHist.binWidth * 0.9,
                  opacity: 0.68,
                },
              ]}
            />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Complete Statistical Comparison (N = {audioCompareData.n.toLocaleString()} samples)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono tabular-nums text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-sans font-medium">Signal</th>
                    <th className="px-3 py-2 text-right font-medium">Mean</th>
                    <th className="px-3 py-2 text-right font-medium">Unbiased Var</th>
                    <th className="px-3 py-2 text-right font-medium">Std Dev</th>
                    <th className="px-3 py-2 text-right font-medium">Min</th>
                    <th className="px-3 py-2 text-right font-medium">Max</th>
                    <th className="px-3 py-2 text-right font-medium">RMS</th>
                    <th className="px-3 py-2 text-right font-medium">Power</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {[
                    { name: 'Original Audio', s: audioCompareData.aStats },
                    { name: 'Noisy Audio', s: audioCompareData.nStats },
                    { name: 'Gaussian Noise (matched σ²)', s: audioCompareData.gStats },
                    { name: 'Uniform Noise (matched σ²)', s: audioCompareData.uStats },
                  ].map((r) => (
                    <tr key={r.name}>
                      <td className="px-3 py-2 font-sans font-medium text-slate-900 dark:text-slate-100">{r.name}</td>
                      <td className="px-3 py-2 text-right">{r.s.mean.toFixed(5)}</td>
                      <td className="px-3 py-2 text-right">{r.s.variance.toFixed(5)}</td>
                      <td className="px-3 py-2 text-right">{r.s.stdDev.toFixed(5)}</td>
                      <td className="px-3 py-2 text-right">{r.s.min.toFixed(4)}</td>
                      <td className="px-3 py-2 text-right">{r.s.max.toFixed(4)}</td>
                      <td className="px-3 py-2 text-right">{r.s.rms.toFixed(5)}</td>
                      <td className="px-3 py-2 text-right">{r.s.power.toFixed(5)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <TeachingSection
        testing="How empirical amplitude distributions compare against theoretical Gaussian and Uniform PDFs, and how sample size (100, 1,000, 10,000) affects estimation accuracy."
        concept="Probability Density Functions, Normalized Histograms, Unbiased Sample Variance (ddof=1) & Law of Large Numbers"
        equation="μ̂ = (1/N) Σ x[n]   |   s² = (1/(N−1)) Σ (x[n] − μ̂)²   |   ∫ p(x) dx = 1"
        graphRepresents="Normalized histograms whose total area equals 1. Theoretical PDF curves are overlaid strictly on synthetic distributions, never blindly assumed for real audio."
        expectedObservation="Increasing N from 100 to 10,000 cuts estimation error by ~10× (1/√N). Real speech and music exhibit sharp silence peaks near zero rather than a flat or Gaussian shape."
        actualInterpretation={`Active audio (${recording.name}) has RMS ${audioCompareData.aStats.rms.toFixed(4)}, unbiased variance ${audioCompareData.aStats.variance.toFixed(5)}, and range [${audioCompareData.aStats.min.toFixed(3)}, ${audioCompareData.aStats.max.toFixed(3)}].`}
        application="Characterizing sensor noise floors, setting ADC dynamic range headroom, and verifying noise normality in statistical detectors."
      />
    </section>
  );
};
