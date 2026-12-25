import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { SignalChart } from '../components/SignalChart';
import { ColabCodePanel, MetricTile, SliderControl } from '../components/LabUI';
import { ExperimentGuide } from '../components/ExperimentGuide';
import { SIGNAL_COLORS } from '../components/signalColors';
import { AnimationControlsBar, usePlaybackAnimation } from '../components/AnimationControls';
import { computeHistogramSampleCount } from '../dsp/animation';
import {
  generateGaussianWhite,
  generateUniformRange,
  uniformRangeTheory,
} from '../dsp/prng';
import { computeHistogram, computeStats, gaussianPDF } from '../dsp/math';
import { EXP2_COLAB_CODE } from '../dsp/colabSnippets';

const SAMPLE_SIZES = [100, 1000, 10000] as const;

const DEFAULTS = {
  sampleSize: 1000 as number,
  gaussMean: 2.0,
  gaussVar: 2.25,
  unifLow: -2.0,
  unifHigh: 2.0,
  seed: 9,
};

export const CourseExp2Distributions: React.FC = () => {
  const [sampleSize, setSampleSize] = useState<number>(DEFAULTS.sampleSize);
  const [gaussMean, setGaussMean] = useState(DEFAULTS.gaussMean);
  const [gaussVar, setGaussVar] = useState(DEFAULTS.gaussVar);
  const [unifLow, setUnifLow] = useState(DEFAULTS.unifLow);
  const [unifHigh, setUnifHigh] = useState(DEFAULTS.unifHigh);
  const [seed, setSeed] = useState(DEFAULTS.seed);

  const safeLow = Math.min(unifLow, unifHigh - 0.5);
  const safeHigh = Math.max(unifHigh, safeLow + 0.5);
  const uTheory = useMemo(() => uniformRangeTheory(safeLow, safeHigh), [safeLow, safeHigh]);

  const analysis = useMemo(() => {
    const numBins = sampleSize <= 100 ? 14 : sampleSize <= 1000 ? 24 : 32;
    const gaussStd = Math.sqrt(gaussVar);

    const comparison = SAMPLE_SIZES.map((n) => {
      const g = generateGaussianWhite(n, gaussVar, seed, gaussMean);
      const u = generateUniformRange(n, safeLow, safeHigh, seed + 503);
      const gStats = computeStats(g);
      const uStats = computeStats(u);
      return {
        n,
        gStats,
        uStats,
        gMeanErr: Math.abs(gStats.mean - gaussMean),
        gVarErr: Math.abs(gStats.variance - gaussVar),
        uMeanErr: Math.abs(uStats.mean - uTheory.mean),
        uVarErr: Math.abs(uStats.variance - uTheory.variance),
      };
    });

    const gActive = generateGaussianWhite(sampleSize, gaussVar, seed, gaussMean);
    const uActive = generateUniformRange(sampleSize, safeLow, safeHigh, seed + 503);
    const gHist = computeHistogram(gActive, numBins);
    const uHist = computeHistogram(uActive, numBins);
    const gStats = computeStats(gActive);
    const uStats = computeStats(uActive);

    const gMinX = gaussMean - 4 * gaussStd;
    const gMaxX = gaussMean + 4 * gaussStd;
    const gCurveX = Array.from({ length: 160 }, (_, i) => gMinX + (i / 159) * (gMaxX - gMinX));
    const gCurveY = gCurveX.map((x) => gaussianPDF(x, gaussMean, gaussVar));

    const span = safeHigh - safeLow;
    const uMinX = safeLow - 0.25 * span;
    const uMaxX = safeHigh + 0.25 * span;
    const uCurveX = Array.from({ length: 200 }, (_, i) => uMinX + (i / 199) * (uMaxX - uMinX));
    const uDensityVal = 1 / span;
    const uCurveY = uCurveX.map((x) => (x >= safeLow && x <= safeHigh ? uDensityVal : 0));

    return {
      comparison,
      gHist,
      uHist,
      gStats,
      uStats,
      gCurveX,
      gCurveY,
      gDomain: [gMinX, gMaxX] as [number, number],
      uCurveX,
      uCurveY,
      uDomain: [uMinX, uMaxX] as [number, number],
    };
  }, [sampleSize, gaussMean, gaussVar, safeLow, safeHigh, seed, uTheory]);

  const animSource = useMemo(() => {
    const g10k = generateGaussianWhite(10000, gaussVar, seed, gaussMean);
    const u10k = generateUniformRange(10000, safeLow, safeHigh, seed + 503);
    const gPeakPdf = gaussianPDF(gaussMean, gaussMean, gaussVar);
    const uPeakPdf = 1 / Math.max(1e-6, safeHigh - safeLow);
    const gHist100 = computeHistogram(g10k.slice(0, 100), 14);
    const gHist1k = computeHistogram(g10k.slice(0, 1000), 24);
    const gHist10k = computeHistogram(g10k, 32);
    const uHist100 = computeHistogram(u10k.slice(0, 100), 14);
    const uHist1k = computeHistogram(u10k.slice(0, 1000), 24);
    const uHist10k = computeHistogram(u10k, 32);
    const maxOf = (arr: readonly number[]) => arr.reduce((m, v) => (v > m ? v : m), 0);
    const gYMax = Math.max(
      gPeakPdf * 1.45,
      maxOf(gHist100.density) * 1.15,
      maxOf(gHist1k.density) * 1.15,
      maxOf(gHist10k.density) * 1.15
    );
    const uYMax = Math.max(
      uPeakPdf * 1.45,
      maxOf(uHist100.density) * 1.15,
      maxOf(uHist1k.density) * 1.15,
      maxOf(uHist10k.density) * 1.15
    );
    return { g10k, u10k, gYDomain: [0, gYMax] as [number, number], uYDomain: [0, uYMax] as [number, number] };
  }, [gaussMean, gaussVar, safeLow, safeHigh, seed]);

  const anim = usePlaybackAnimation({
    durationSec: 7,
    resetKey: `${gaussMean}-${gaussVar}-${safeLow}-${safeHigh}-${seed}`,
    defaultMode: 'static',
  });

  const isAnim = anim.mode === 'animation';
  const animN = isAnim ? computeHistogramSampleCount(anim.progress, 10000, 100) : sampleSize;

  const animView = useMemo(() => {
    if (!isAnim) return null;
    const bins = animN <= 100 ? 14 : animN <= 1000 ? 24 : 32;
    const gSlice = animSource.g10k.slice(0, animN);
    const uSlice = animSource.u10k.slice(0, animN);
    return {
      gHist: computeHistogram(gSlice, bins),
      uHist: computeHistogram(uSlice, bins),
      gStats: computeStats(gSlice),
      uStats: computeStats(uSlice),
    };
  }, [isAnim, animN, animSource]);

  const activeN = isAnim ? animN : sampleSize;
  const activeGHist = animView ? animView.gHist : analysis.gHist;
  const activeUHist = animView ? animView.uHist : analysis.uHist;
  const activeGStats = animView ? animView.gStats : analysis.gStats;
  const activeUStats = animView ? animView.uStats : analysis.uStats;

  const handleReset = () => {
    setSampleSize(DEFAULTS.sampleSize);
    setGaussMean(DEFAULTS.gaussMean);
    setGaussVar(DEFAULTS.gaussVar);
    setUnifLow(DEFAULTS.unifLow);
    setUnifHigh(DEFAULTS.unifHigh);
    setSeed(DEFAULTS.seed);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Experiment 2 · Chapter 9 Sections 9.6–9.14 &amp; 9.40
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Probability Distributions &amp; Statistical Properties
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Compare normalized histograms against theoretical PDFs and see how sample mean and
            unbiased sample variance (N − 1 denominator) converge as N grows.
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
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Active Histogram Sample Size N
            </div>
            <div
              role="radiogroup"
              aria-label="Sample size N"
              className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
            >
              {SAMPLE_SIZES.map((n) => {
                const active = sampleSize === n;
                return (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSampleSize(n);
                      if (isAnim) anim.setMode('static');
                    }}
                    className={`py-1.5 text-xs font-mono font-semibold rounded-md cursor-pointer transition-colors ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {n.toLocaleString()}
                  </button>
                );
              })}
            </div>
          </div>

          <SliderControl
            id="exp2-seed"
            label="Random seed"
            value={seed}
            min={1}
            max={100}
            step={1}
            onChange={setSeed}
          />

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Gaussian Parameters
            </h3>
            <SliderControl
              id="exp2-g-mean"
              label="Mean μ"
              value={gaussMean}
              min={-3}
              max={5}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={setGaussMean}
            />
            <SliderControl
              id="exp2-g-var"
              label="Variance σ²"
              value={gaussVar}
              min={0.25}
              max={6}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={setGaussVar}
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Uniform Interval [a, b]
            </h3>
            <SliderControl
              id="exp2-u-low"
              label="Lower limit a"
              value={unifLow}
              min={-5}
              max={2}
              step={0.5}
              format={(v) => v.toFixed(1)}
              onChange={setUnifLow}
            />
            <SliderControl
              id="exp2-u-high"
              label="Upper limit b"
              value={unifHigh}
              min={-1}
              max={6}
              step={0.5}
              format={(v) => v.toFixed(1)}
              onChange={setUnifHigh}
            />
          </div>

          <p className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Note: Not every real-world random signal is Gaussian. Quantization error and bounded
            sensor rounding are commonly modeled as Uniform distributions.
          </p>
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
            positionLabel={`N = ${activeN.toLocaleString()} / 10,000`}
            helperText="Log scale: 100 → 1,000 → 10,000"
            testIdPrefix="exp2"
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <SignalChart
              testId="exp2-gaussian-hist"
              title={`Gaussian Histogram vs PDF (N = ${activeN.toLocaleString()})`}
              subtitle={`Theoretical μ = ${gaussMean.toFixed(2)}, σ² = ${gaussVar.toFixed(2)}`}
              xLabel="Amplitude x"
              yLabel="Probability density"
              xDomain={analysis.gDomain}
              yDomain={animSource.gYDomain}
              height={260}
              series={[
                {
                  id: 'g-hist',
                  label: 'Empirical density',
                  x: activeGHist.centers,
                  y: activeGHist.density,
                  color: SIGNAL_COLORS.histogram,
                  type: 'bar',
                  barWidth: activeGHist.binWidth * 0.9,
                  opacity: 0.65,
                },
                {
                  id: 'g-pdf',
                  label: 'Theoretical PDF',
                  x: analysis.gCurveX,
                  y: analysis.gCurveY,
                  color: SIGNAL_COLORS.pdfCurve,
                  strokeWidth: 2,
                },
              ]}
            />

            <SignalChart
              testId="exp2-uniform-hist"
              title={`Uniform Histogram vs PDF (N = ${activeN.toLocaleString()})`}
              subtitle={`Theoretical μ = ${uTheory.mean.toFixed(2)}, σ² = ${uTheory.variance.toFixed(3)}`}
              xLabel="Amplitude x"
              yLabel="Probability density"
              xDomain={analysis.uDomain}
              yDomain={animSource.uYDomain}
              height={260}
              series={[
                {
                  id: 'u-hist',
                  label: 'Empirical density',
                  x: activeUHist.centers,
                  y: activeUHist.density,
                  color: SIGNAL_COLORS.uniform,
                  type: 'bar',
                  barWidth: activeUHist.binWidth * 0.9,
                  opacity: 0.65,
                },
                {
                  id: 'u-pdf',
                  label: 'Theoretical PDF',
                  x: analysis.uCurveX,
                  y: analysis.uCurveY,
                  color: SIGNAL_COLORS.pdfCurve,
                  strokeWidth: 2,
                },
              ]}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile
              label="Gaussian Sample Mean μ̂"
              value={activeGStats.mean.toFixed(4)}
              sublabel={`Error: ${Math.abs(activeGStats.mean - gaussMean).toFixed(4)}${isAnim ? ` · N=${activeN.toLocaleString()}` : ''}`}
            />
            <MetricTile
              label="Gaussian Unbiased Var s²"
              value={activeGStats.variance.toFixed(4)}
              sublabel={`Error: ${Math.abs(activeGStats.variance - gaussVar).toFixed(4)}${isAnim ? ` · N=${activeN.toLocaleString()}` : ''}`}
            />
            <MetricTile
              label="Uniform Sample Mean μ̂"
              value={activeUStats.mean.toFixed(4)}
              sublabel={`Error: ${Math.abs(activeUStats.mean - uTheory.mean).toFixed(4)}${isAnim ? ` · N=${activeN.toLocaleString()}` : ''}`}
            />
            <MetricTile
              label="Uniform Unbiased Var s²"
              value={activeUStats.variance.toFixed(4)}
              sublabel={`Error: ${Math.abs(activeUStats.variance - uTheory.variance).toFixed(4)}${isAnim ? ` · N=${activeN.toLocaleString()}` : ''}`}
            />
          </div>

          {/* Convergence table across 100, 1,000, 10,000 */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Sample-Length Convergence Table (Theoretical vs Estimated)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uses unbiased sample variance s² with denominator (N − 1), matching NumPy ddof = 1.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-semibold">Sample Length N</th>
                    <th className="py-2.5 px-3 font-semibold">Gauss μ̂ (err)</th>
                    <th className="py-2.5 px-3 font-semibold">Gauss s² (err)</th>
                    <th className="py-2.5 px-3 font-semibold">Unif μ̂ (err)</th>
                    <th className="py-2.5 px-4 font-semibold">Unif s² (err)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {analysis.comparison.map((row) => {
                    const isActive = row.n === sampleSize;
                    return (
                      <tr
                        key={row.n}
                        className={
                          isActive
                            ? 'bg-sky-50/60 dark:bg-sky-950/30 font-semibold text-slate-900 dark:text-white'
                            : 'text-slate-700 dark:text-slate-300'
                        }
                      >
                        <td className="py-2.5 px-4">{row.n.toLocaleString()}</td>
                        <td className="py-2.5 px-3">
                          {row.gStats.mean.toFixed(4)}{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            ({row.gMeanErr.toFixed(4)})
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          {row.gStats.variance.toFixed(4)}{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            ({row.gVarErr.toFixed(4)})
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          {row.uStats.mean.toFixed(4)}{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            ({row.uMeanErr.toFixed(4)})
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          {row.uStats.variance.toFixed(4)}{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            ({row.uVarErr.toFixed(4)})
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                    <td className="py-2 px-4 font-sans font-semibold">Theoretical</td>
                    <td className="py-2 px-3">{gaussMean.toFixed(4)}</td>
                    <td className="py-2 px-3">{gaussVar.toFixed(4)}</td>
                    <td className="py-2 px-3">{uTheory.mean.toFixed(4)}</td>
                    <td className="py-2 px-4">{uTheory.variance.toFixed(4)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <ExperimentGuide
            objective="Verify empirical amplitude distributions using normalized histograms overlaid with theoretical PDFs, and quantify how sample size N affects mean and unbiased variance estimates."
            theory="Population parameters (μ, σ²) describe the underlying random process exactly, whereas sample estimates (μ̂, s²) are computed from N finite observations. Increasing N reduces estimation variance and aligns empirical histogram bars with the theoretical density curve."
            equation="μ̂ = (1/N) Σ x[n]    |    s² = (1/(N − 1)) Σ (x[n] − μ̂)²    |    f_Gauss(x) = (1/√(2πσ²)) exp(−(x−μ)²/(2σ²))"
            equationCaption="For Uniform(a, b), f_U(x) = 1/(b − a) on [a, b] and 0 elsewhere. Normalization makes total histogram area equal 1."
            controlsDescription="Toggle N between 100, 1,000, and 10,000 samples to inspect the histogram smoothing. Adjust Gaussian mean/variance, Uniform interval limits, and random seed."
            graphDescription="Blue bars (Gaussian) and orange bars (Uniform) show normalized empirical densities; solid red curves show the exact theoretical probability density functions."
            expectedObservation="At N = 100 the histograms appear jagged with noticeable gaps and estimation errors. At N = 1,000 and especially N = 10,000, bars settle closely onto the bell curve and flat rectangle."
            actualResult={`Active N=${sampleSize} | Gauss μ̂=${analysis.gStats.mean.toFixed(4)} (theo ${gaussMean.toFixed(2)}), s²=${analysis.gStats.variance.toFixed(4)} (theo ${gaussVar.toFixed(2)}) | Unif μ̂=${analysis.uStats.mean.toFixed(4)} (theo ${uTheory.mean.toFixed(2)}), s²=${analysis.uStats.variance.toFixed(4)} (theo ${uTheory.variance.toFixed(4)})`}
            interpretation="Finite sequences yield statistical estimates rather than exact truth. Collecting more samples reduces estimation error, which is essential whenever characterizing real sensor or receiver noise."
          />

          <ColabCodePanel title="Experiment 2 (Distributions & Statistics)" code={EXP2_COLAB_CODE} />
        </div>
      </div>
    </div>
  );
};
