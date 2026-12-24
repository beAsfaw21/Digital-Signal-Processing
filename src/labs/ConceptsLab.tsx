import React, { useMemo, useState } from 'react';
import {
  generateAR1,
  generateGaussianWhite,
  generateUniformWhite,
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
import { SignalChart } from '../components/SignalChart';
import { SIGNAL_COLORS } from '../components/signalColors';
import {
  EquationBlock,
  InsightCallout,
  MetricTile,
  ModeSwitcher,
  SliderControl,
  type LearningMode,
} from '../components/LabUI';

type NoiseScenario = 'gauss-white' | 'uniform-white' | 'gauss-corr' | 'nongauss-corr';
type ConceptTab = 'gaussian-white' | 'mean-var';

const DEFAULT_CONCEPTS = {
  scenario: 'uniform-white' as NoiseScenario,
  arCoeff: 0.8,
  targetMean: 0.0,
  targetVariance: 1.0,
  seed: 55,
  fs: 1000,
};

const SCENARIO_META: Record<
  NoiseScenario,
  {
    title: string;
    distribution: string;
    spectrum: string;
    summary: string;
  }
> = {
  'gauss-white': {
    title: 'Gaussian White Noise',
    distribution: 'Gaussian (Bell Curve)',
    spectrum: 'White (Flat PSD)',
    summary: 'Independent samples drawn from N(0, σ²). Bell-shaped histogram and flat spectrum with Rxx[k] ≈ 0 for k ≠ 0.',
  },
  'uniform-white': {
    title: 'Uniform White Noise',
    distribution: 'Uniform (Flat Box)',
    spectrum: 'White (Flat PSD)',
    summary: 'Flat rectangular histogram between ±√(3σ²), yet still uncorrelated sample-to-sample—proving "white" does NOT require Gaussian!',
  },
  'gauss-corr': {
    title: 'Gaussian Correlated Noise',
    distribution: 'Gaussian (Bell Curve)',
    spectrum: 'Colored (Low-Pass)',
    summary: 'AR(1) process with Gaussian innovation. A linear combination of Gaussians stays Gaussian, yet memory creates strong correlation and sloped PSD.',
  },
  'nongauss-corr': {
    title: 'Non-Gaussian Correlated Noise',
    distribution: 'Laplace (Peaked / Heavy-Tail)',
    spectrum: 'Colored (Low-Pass)',
    summary: 'AR(1) driven by Laplace innovations. Sharp central peak with heavier tails than a bell curve, combined with strong lag correlation.',
  },
};

export const ConceptsLab: React.FC = () => {
  const [tab, setTab] = useState<ConceptTab>('gaussian-white');
  const [mode, setMode] = useState<LearningMode>('experiment');
  const [params, setParams] = useState(DEFAULT_CONCEPTS);

  const handleReset = () => setParams(DEFAULT_CONCEPTS);
  const handleNewRealization = () =>
    setParams((p) => ({ ...p, seed: ((p.seed * 1664525 + 1013904223) % 9999) + 1 }));

  // 4-Scenario Gaussian vs White comparison data
  const gwData = useMemo(() => {
    const length = 2048;
    const { scenario, arCoeff, seed, fs } = params;
    let signal: number[];
    // Scale innovation variance so AR(1) stationary variance ≈ 1.0 for fair comparison
    const arInnovVar = Math.max(0.05, 1 - arCoeff * arCoeff);

    if (scenario === 'gauss-white') {
      signal = generateGaussianWhite(length, 1.0, seed, 0);
    } else if (scenario === 'uniform-white') {
      signal = generateUniformWhite(length, 1.0, seed, 0);
    } else if (scenario === 'gauss-corr') {
      signal = generateAR1(length, arCoeff, arInnovVar, seed, 'gaussian');
    } else {
      signal = generateAR1(length, arCoeff, arInnovVar, seed, 'laplace');
    }

    const stats = computeStats(signal);
    const hist = computeHistogram(signal, 28);
    const rxx = autocorrelation(signal, 20, 'normalized');
    const psd = welchPSD(signal, fs, 128);
    const flatTheo = theoreticalWhitePSD(psd.frequencies, stats.variance, fs);

    // Build smooth theoretical PDF curve across histogram x-range
    const pdfX: number[] = [];
    const pdfGauss: number[] = [];
    const pdfUnif: number[] = [];
    const xMin = hist.centers[0] - hist.binWidth;
    const xMax = hist.centers[hist.centers.length - 1] + hist.binWidth;
    for (let i = 0; i <= 80; i++) {
      const xv = xMin + (i / 80) * (xMax - xMin);
      pdfX.push(xv);
      pdfGauss.push(gaussianPDF(xv, stats.mean, stats.variance));
      pdfUnif.push(uniformPDF(xv, stats.mean, stats.variance));
    }

    const viewLen = 140;
    const nAxis = Array.from({ length: viewLen }, (_, i) => i);

    return {
      signalView: signal.slice(0, viewLen),
      nAxis,
      stats,
      hist,
      pdfX,
      pdfGauss,
      pdfUnif,
      rxx,
      psd,
      flatTheo,
    };
  }, [params]);

  // Mean & Variance Convergence across N = 100, 1000, 10000
  const mvData = useMemo(() => {
    const { targetMean, targetVariance, seed } = params;
    const full = generateGaussianWhite(10000, targetVariance, seed, targetMean);
    const sizes = [100, 1000, 10000];
    const rows = sizes.map((n) => {
      const slice = full.slice(0, n);
      const s = computeStats(slice);
      return {
        n,
        mean: s.mean,
        variance: s.variance,
        stdDev: s.stdDev,
        meanErr: Math.abs(s.mean - targetMean),
        varErr: Math.abs(s.variance - targetVariance),
      };
    });

    // Build running sample mean & variance curve across log-spaced checkpoints
    const checkpoints: number[] = [];
    const runMean: number[] = [];
    const runVar: number[] = [];
    for (let i = 10; i <= 10000; i = Math.floor(i * 1.18) + 1) {
      const s = computeStats(full.slice(0, i));
      checkpoints.push(i);
      runMean.push(s.mean);
      runVar.push(s.variance);
    }
    if (checkpoints[checkpoints.length - 1] !== 10000) {
      const s = computeStats(full);
      checkpoints.push(10000);
      runMean.push(s.mean);
      runVar.push(s.variance);
    }

    const hist10k = computeHistogram(full, 30);
    return {
      rows,
      checkpoints,
      runMean,
      runVar,
      theoMeanLine: checkpoints.map(() => targetMean),
      theoVarLine: checkpoints.map(() => targetVariance),
      hist10k,
      fullStats: rows[2],
    };
  }, [params]);

  const meta = SCENARIO_META[params.scenario];

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Supporting Concepts Laboratory
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {tab === 'gaussian-white' ? 'Gaussian vs. White Noise' : 'Mean, Variance & Sample Size'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            {tab === 'gaussian-white'
              ? 'Separate amplitude distribution (histogram shape) from spectral correlation (autocorrelation and PSD).'
              : 'Compare finite-sample estimates against theoretical values across 100, 1,000, and 10,000 samples.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Supporting concept"
          className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 self-start"
        >
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'gaussian-white'}
            onClick={() => setTab('gaussian-white')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'gaussian-white'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Gaussian vs. White
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'mean-var'}
            onClick={() => setTab('mean-var')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'mean-var'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Mean & Variance
          </button>
        </div>
      </div>

      <ModeSwitcher
        mode={mode}
        onChange={setMode}
        onReset={handleReset}
        onNewRealization={handleNewRealization}
      />

      {tab === 'gaussian-white' && (
        <>
          {mode === 'learn' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Two Independent Properties
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-4xl">
                Students frequently confuse “Gaussian” and “white” because AWGN (Additive White Gaussian Noise) combines both words. In reality, <strong>Gaussian</strong> specifies the single-sample amplitude distribution (histogram shape), while <strong>white</strong> specifies that different samples are uncorrelated (flat PSD across all frequencies).
              </p>
              <EquationBlock
                equation="Gaussian: f(x) = (1/√(2πσ²)) · exp(−(x−μ)² / 2σ²)     |     White: Rxx[k] = σ²·δ[k]"
                caption="All four combinations exist in engineering: Uniform white (quantization noise), Gaussian colored (filtered thermal noise), and Non-Gaussian colored (impulsive interference)."
              />
            </div>
          )}

          {mode === 'application' && (
            <InsightCallout title="Why This Distinction Matters in DSP Hardware">
              <p>
                ADC quantization error is modeled as <strong>Uniform white noise</strong> (flat box PDF between ±Δ/2, flat PSD), whereas thermal resistor noise is <strong>Gaussian white noise</strong>. Once thermal noise passes through an analog anti-aliasing filter before sampling, it becomes <strong>Gaussian correlated (colored) noise</strong>—still bell-shaped, no longer white!
              </p>
            </InsightCallout>
          )}

          {/* Scenario Selector Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(Object.keys(SCENARIO_META) as NoiseScenario[]).map((key) => {
              const info = SCENARIO_META[key];
              const active = params.scenario === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setParams((p) => ({ ...p, scenario: key }))}
                  className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                    active
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div
                    className={`text-xs font-semibold ${
                      active ? 'text-sky-900 dark:text-sky-200' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {info.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {info.distribution} · {info.spectrum}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile label="Amplitude PDF" value={meta.distribution.split(' ')[0]} sublabel={meta.distribution} />
            <MetricTile label="Spectral Property" value={meta.spectrum.split(' ')[0]} sublabel={meta.spectrum} tone="accent" />
            <MetricTile label="Sample Mean μ̂" value={gwData.stats.mean.toFixed(3)} sublabel="Target ≈ 0.000" />
            <MetricTile label="Sample Variance σ̂²" value={gwData.stats.variance.toFixed(3)} sublabel="Target ≈ 1.000" tone="positive" />
          </div>

          {(params.scenario === 'gauss-corr' || params.scenario === 'nongauss-corr') && (
            <div className="max-w-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3">
              <SliderControl
                id="gw-ar"
                label="Correlation Strength (a)"
                value={params.arCoeff}
                min={0.2}
                max={0.92}
                step={0.02}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setParams((p) => ({ ...p, arCoeff: v }))}
              />
            </div>
          )}

          {/* 4-Panel View: Waveform, Histogram, Autocorrelation, PSD */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="1. Time-Domain Waveform"
              subtitle={meta.title}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={225}
              precision={3}
              testId="chart-gw-time"
              series={[
                {
                  id: 'gw-t',
                  label: 'x[n]',
                  x: gwData.nAxis,
                  y: gwData.signalView,
                  color: SIGNAL_COLORS.original,
                  strokeWidth: 1.5,
                },
              ]}
            />

            <SignalChart
              title="2. Amplitude Histogram vs. Theoretical PDF"
              subtitle="Reveals whether amplitudes follow a Gaussian bell curve"
              xLabel="Amplitude value"
              yLabel="Probability Density"
              height={225}
              precision={3}
              testId="chart-gw-hist"
              series={[
                {
                  id: 'hist',
                  label: 'Sample Histogram',
                  x: gwData.hist.centers,
                  y: gwData.hist.density,
                  color: SIGNAL_COLORS.histogram,
                  type: 'bar',
                  barWidth: gwData.hist.binWidth * 0.88,
                  opacity: 0.65,
                },
                {
                  id: 'gauss-pdf',
                  label: 'Gaussian PDF',
                  x: gwData.pdfX,
                  y: gwData.pdfGauss,
                  color: SIGNAL_COLORS.pdfCurve,
                  strokeWidth: 1.8,
                },
                ...(params.scenario === 'uniform-white'
                  ? [
                      {
                        id: 'unif-pdf',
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
              title="3. Normalized Autocorrelation ρxx[k]"
              subtitle="Reveals sample-to-sample correlation (white = impulse at lag 0)"
              xLabel="Lag k (samples)"
              yLabel="ρxx[k]"
              height={225}
              precision={3}
              testId="chart-gw-rxx"
              series={[
                {
                  id: 'gw-rxx',
                  label: 'ρxx[k]',
                  x: gwData.rxx.lags,
                  y: gwData.rxx.values,
                  color: SIGNAL_COLORS.correlation,
                  type: 'stem',
                },
              ]}
            />

            <SignalChart
              title="4. Power Spectral Density (Welch)"
              subtitle="Reveals whether energy is flat across frequency"
              xLabel="Frequency (Hz)"
              yLabel="PSD (V²/Hz)"
              height={225}
              precision={5}
              xUnit="Hz"
              testId="chart-gw-psd"
              series={[
                {
                  id: 'gw-psd',
                  label: 'Welch PSD',
                  x: gwData.psd.frequencies,
                  y: gwData.psd.psd,
                  color: SIGNAL_COLORS.psdAfter,
                  type: 'area',
                  strokeWidth: 1.8,
                },
                {
                  id: 'gw-flat',
                  label: 'Flat White Ref',
                  x: gwData.psd.frequencies,
                  y: gwData.flatTheo,
                  color: SIGNAL_COLORS.noise,
                  dashed: true,
                  strokeWidth: 1.4,
                },
              ]}
            />
          </div>

          <InsightCallout title="Key Observation">
            <p>{meta.summary}</p>
          </InsightCallout>
        </>
      )}

      {tab === 'mean-var' && (
        <>
          {mode === 'learn' && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Law of Large Numbers: Sample vs. Theoretical Statistics
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-4xl">
                Because a single finite realization is random, its sample mean <span className="font-mono">μ̂</span> and sample variance <span className="font-mono">σ̂²</span> differ slightly from the true theoretical values. By the Law of Large Numbers, estimation error shrinks proportionally to <span className="font-mono">1 / √N</span> as sample size <span className="font-mono">N</span> increases.
              </p>
              <EquationBlock
                equation="μ̂ = (1/N) Σ x[n]     |     σ̂² = (1/(N−1)) Σ (x[n] − μ̂)²     |     std(μ̂) = σ / √N"
                pythonCode="np.mean(x), np.var(x, ddof=1), np.std(x, ddof=1)"
                caption="Dividing variance by (N − 1) rather than N applies Bessel's correction, making σ̂² an unbiased estimator."
              />
            </div>
          )}

          {mode === 'application' && (
            <InsightCallout title="Choosing Sample Size in Measurements">
              <p>
                To cut measurement uncertainty on a noisy DC voltage mean in half, you must collect <strong>4× as many samples</strong> (not 2×). Notice below how moving from N = 100 to N = 10,000 (100× more data) reduces typical standard error by roughly 10×.
              </p>
            </InsightCallout>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
              <SliderControl
                id="mv-mean"
                label="Theoretical Mean (μ)"
                value={params.targetMean}
                min={-3}
                max={3}
                step={0.25}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setParams((p) => ({ ...p, targetMean: v }))}
              />
              <SliderControl
                id="mv-var"
                label="Theoretical Variance (σ²)"
                value={params.targetVariance}
                min={0.25}
                max={6.0}
                step={0.25}
                format={(v) => v.toFixed(2)}
                onChange={(v) => setParams((p) => ({ ...p, targetVariance: v }))}
                helper={`Theoretical std dev σ = ${Math.sqrt(params.targetVariance).toFixed(3)}`}
              />
              <SliderControl
                id="mv-seed"
                label="Random Seed"
                value={params.seed}
                min={1}
                max={999}
                step={1}
                onChange={(v) => setParams((p) => ({ ...p, seed: v }))}
              />
            </aside>

            <div className="xl:col-span-9 space-y-4">
              {/* Comparison Table for 100, 1000, 10000 */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Sample Estimates vs. Theoretical Values (N = 100 · 1,000 · 10,000)
                  </h3>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    Gaussian i.i.d.
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="text-left font-medium px-4 py-2.5">Samples (N)</th>
                        <th className="text-right font-medium px-4 py-2.5">Sample Mean μ̂</th>
                        <th className="text-right font-medium px-4 py-2.5">Theory μ</th>
                        <th className="text-right font-medium px-4 py-2.5">Sample Var σ̂²</th>
                        <th className="text-right font-medium px-4 py-2.5">Theory σ²</th>
                        <th className="text-right font-medium px-4 py-2.5">Std Dev σ̂</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mvData.rows.map((r) => (
                        <tr
                          key={r.n}
                          className="border-b last:border-b-0 border-slate-100 dark:border-slate-800/70 text-slate-800 dark:text-slate-200"
                        >
                          <td className="px-4 py-2.5 font-semibold">{r.n.toLocaleString()}</td>
                          <td className="px-4 py-2.5 text-right">{r.mean.toFixed(4)}</td>
                          <td className="px-4 py-2.5 text-right text-slate-500 dark:text-slate-400">
                            {params.targetMean.toFixed(4)}
                          </td>
                          <td className="px-4 py-2.5 text-right">{r.variance.toFixed(4)}</td>
                          <td className="px-4 py-2.5 text-right text-slate-500 dark:text-slate-400">
                            {params.targetVariance.toFixed(4)}
                          </td>
                          <td className="px-4 py-2.5 text-right">{r.stdDev.toFixed(4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <SignalChart
                  title="Running Sample Mean Convergence"
                  subtitle="Oscillates widely at small N, converges toward theoretical μ"
                  xLabel="Sample count N"
                  yLabel="Sample Mean μ̂"
                  height={240}
                  precision={3}
                  testId="chart-mv-mean"
                  series={[
                    {
                      id: 'run-mean',
                      label: 'Running μ̂(N)',
                      x: mvData.checkpoints,
                      y: mvData.runMean,
                      color: SIGNAL_COLORS.original,
                      strokeWidth: 1.8,
                    },
                    {
                      id: 'theo-mean',
                      label: 'Theoretical μ',
                      x: mvData.checkpoints,
                      y: mvData.theoMeanLine,
                      color: SIGNAL_COLORS.noise,
                      dashed: true,
                      strokeWidth: 1.5,
                    },
                  ]}
                />

                <SignalChart
                  title="Running Sample Variance Convergence"
                  subtitle="Sample variance stabilizes near σ² as N approaches 10,000"
                  xLabel="Sample count N"
                  yLabel="Sample Variance σ̂²"
                  height={240}
                  precision={3}
                  testId="chart-mv-var"
                  series={[
                    {
                      id: 'run-var',
                      label: 'Running σ̂²(N)',
                      x: mvData.checkpoints,
                      y: mvData.runVar,
                      color: SIGNAL_COLORS.filtered,
                      strokeWidth: 1.8,
                    },
                    {
                      id: 'theo-var',
                      label: 'Theoretical σ²',
                      x: mvData.checkpoints,
                      y: mvData.theoVarLine,
                      color: SIGNAL_COLORS.noise,
                      dashed: true,
                      strokeWidth: 1.5,
                    },
                  ]}
                />
              </div>

              <SignalChart
                title="Amplitude Distribution at N = 10,000"
                subtitle={`Empirical histogram converges smoothly to N(μ = ${params.targetMean.toFixed(2)}, σ² = ${params.targetVariance.toFixed(2)})`}
                xLabel="Amplitude"
                yLabel="Probability Density"
                height={220}
                precision={3}
                series={[
                  {
                    id: 'hist-10k',
                    label: 'Histogram (N=10,000)',
                    x: mvData.hist10k.centers,
                    y: mvData.hist10k.density,
                    color: SIGNAL_COLORS.histogram,
                    type: 'bar',
                    barWidth: mvData.hist10k.binWidth * 0.9,
                    opacity: 0.72,
                  },
                ]}
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
};
