import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { SignalChart } from '../components/SignalChart';
import { ColabCodePanel, MetricTile, SliderControl } from '../components/LabUI';
import { ExperimentGuide } from '../components/ExperimentGuide';
import { SIGNAL_COLORS } from '../components/signalColors';
import { AnimationControlsBar, usePlaybackAnimation } from '../components/AnimationControls';
import { computePaddedBounds, progressToCount, slicePrefix } from '../dsp/animation';
import {
  generateGaussianWhite,
  generateUniformRange,
  uniformRangeTheory,
} from '../dsp/prng';
import { computeStats } from '../dsp/math';
import { EXP1_COLAB_CODE } from '../dsp/colabSnippets';

const DEFAULTS = {
  length: 1000,
  displayCount: 200,
  gaussMean: 2.0,
  gaussVar: 2.25,
  unifLow: -2.0,
  unifHigh: 2.0,
  seed: 9,
};

export const CourseExp1Generation: React.FC = () => {
  const [length, setLength] = useState(DEFAULTS.length);
  const [displayCount, setDisplayCount] = useState(DEFAULTS.displayCount);
  const [gaussMean, setGaussMean] = useState(DEFAULTS.gaussMean);
  const [gaussVar, setGaussVar] = useState(DEFAULTS.gaussVar);
  const [unifLow, setUnifLow] = useState(DEFAULTS.unifLow);
  const [unifHigh, setUnifHigh] = useState(DEFAULTS.unifHigh);
  const [seed, setSeed] = useState(DEFAULTS.seed);

  const safeLow = Math.min(unifLow, unifHigh - 0.5);
  const safeHigh = Math.max(unifHigh, safeLow + 0.5);

  const data = useMemo(() => {
    // Two independent realizations from each distribution (different offsets of fixed seed)
    const g1 = generateGaussianWhite(length, gaussVar, seed, gaussMean);
    const g2 = generateGaussianWhite(length, gaussVar, seed + 1009, gaussMean);
    const u1 = generateUniformRange(length, safeLow, safeHigh, seed + 2017);
    const u2 = generateUniformRange(length, safeLow, safeHigh, seed + 3023);
    const whiteNoise = generateGaussianWhite(length, 1.0, seed + 4031, 0);

    const g1Stats = computeStats(g1);
    const g2Stats = computeStats(g2);
    const u1Stats = computeStats(u1);
    const u2Stats = computeStats(u2);
    const wnStats = computeStats(whiteNoise);
    const uTheory = uniformRangeTheory(safeLow, safeHigh);

    const shown = Math.min(displayCount, length);
    const nIdx = Array.from({ length: shown }, (_, i) => i);

    return {
      nIdx,
      g1Slice: g1.slice(0, shown),
      g2Slice: g2.slice(0, shown),
      u1Slice: u1.slice(0, shown),
      u2Slice: u2.slice(0, shown),
      wnSlice: whiteNoise.slice(0, shown),
      g1Stats,
      g2Stats,
      u1Stats,
      u2Stats,
      wnStats,
      uTheory,
      shown,
    };
  }, [length, displayCount, gaussMean, gaussVar, safeLow, safeHigh, seed]);

  const anim = usePlaybackAnimation({
    durationSec: 6,
    resetKey: `${length}-${displayCount}-${gaussMean}-${gaussVar}-${safeLow}-${safeHigh}-${seed}`,
    defaultMode: 'static',
  });

  const bounds = useMemo(() => {
    const xDom: [number, number] = [0, Math.max(1, data.shown - 1)];
    return {
      xDomain: xDom,
      gY: computePaddedBounds([data.g1Slice, data.g2Slice]),
      uY: computePaddedBounds([data.u1Slice, data.u2Slice]),
      wnY: computePaddedBounds([data.wnSlice]),
    };
  }, [data]);

  const isAnim = anim.mode === 'animation';
  const visibleCount = isAnim ? progressToCount(anim.progress, data.shown, 1) : data.shown;
  const plotN = isAnim ? slicePrefix(data.nIdx, visibleCount) : data.nIdx;
  const plotG1 = isAnim ? slicePrefix(data.g1Slice, visibleCount) : data.g1Slice;
  const plotG2 = isAnim ? slicePrefix(data.g2Slice, visibleCount) : data.g2Slice;
  const plotU1 = isAnim ? slicePrefix(data.u1Slice, visibleCount) : data.u1Slice;
  const plotU2 = isAnim ? slicePrefix(data.u2Slice, visibleCount) : data.u2Slice;
  const plotWn = isAnim ? slicePrefix(data.wnSlice, visibleCount) : data.wnSlice;
  const animCursor = isAnim
    ? { x: Math.max(0, visibleCount - 1), label: `n = ${Math.max(0, visibleCount - 1)}` }
    : null;

  const handleReset = () => {
    setLength(DEFAULTS.length);
    setDisplayCount(DEFAULTS.displayCount);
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
            Experiment 1 · Chapter 9 Sections 9.2–9.5 &amp; 9.53
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Random-Signal Generation
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Generate Gaussian and Uniform random sequences and compare two independent realizations
            drawn from the exact same probability distribution.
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
        {/* Controls Panel */}
        <aside className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Sequence Controls
            </h3>
            <SliderControl
              id="exp1-length"
              label="Total samples N"
              value={length}
              min={200}
              max={2000}
              step={100}
              onChange={setLength}
            />
            <SliderControl
              id="exp1-display"
              label="Samples shown"
              value={displayCount}
              min={50}
              max={500}
              step={50}
              onChange={setDisplayCount}
              helper="First portion plotted against sample index n."
            />
            <SliderControl
              id="exp1-seed"
              label="Random seed"
              value={seed}
              min={1}
              max={100}
              step={1}
              onChange={setSeed}
              helper="Default seed = 9 (matches Colab notebook)."
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Gaussian N(μ, σ²)
            </h3>
            <SliderControl
              id="exp1-g-mean"
              label="Mean μ"
              value={gaussMean}
              min={-3}
              max={5}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={setGaussMean}
            />
            <SliderControl
              id="exp1-g-var"
              label="Variance σ²"
              value={gaussVar}
              min={0.25}
              max={6}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={setGaussVar}
              helper={`Std dev σ = ${Math.sqrt(gaussVar).toFixed(2)}`}
            />
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Uniform [a, b]
            </h3>
            <SliderControl
              id="exp1-u-low"
              label="Lower limit a"
              value={unifLow}
              min={-5}
              max={2}
              step={0.5}
              format={(v) => v.toFixed(1)}
              onChange={setUnifLow}
            />
            <SliderControl
              id="exp1-u-high"
              label="Upper limit b"
              value={unifHigh}
              min={-1}
              max={6}
              step={0.5}
              format={(v) => v.toFixed(1)}
              onChange={setUnifHigh}
              helper={`Theoretical μ = ${data.uTheory.mean.toFixed(2)}, σ² = ${data.uTheory.variance.toFixed(3)}`}
            />
          </div>
        </aside>

        {/* Charts & Numerical Results */}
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
            positionLabel={`Sample ${visibleCount} / ${data.shown}`}
            helperText="Static View keeps zoom & full inspection"
            testIdPrefix="exp1"
          />

          <SignalChart
            testId="exp1-gaussian-chart"
            title="Gaussian Random Process — Two Independent Realizations"
            subtitle={`First ${data.shown} of ${length} samples · μ = ${gaussMean.toFixed(2)}, σ² = ${gaussVar.toFixed(2)}, seed = ${seed}`}
            xLabel="Sample index n"
            yLabel="Amplitude"
            xDomain={bounds.xDomain}
            yDomain={bounds.gY}
            cursor={animCursor}
            height={230}
            series={[
              {
                id: 'g1',
                label: 'Realization 1',
                x: plotN,
                y: plotG1,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.5,
              },
              {
                id: 'g2',
                label: 'Realization 2',
                x: plotN,
                y: plotG2,
                color: SIGNAL_COLORS.received,
                strokeWidth: 1.3,
                opacity: 0.85,
              },
            ]}
          />

          <SignalChart
            testId="exp1-uniform-chart"
            title="Uniform Random Process — Two Independent Realizations"
            subtitle={`Interval [${safeLow.toFixed(1)}, ${safeHigh.toFixed(1)}] · First ${data.shown} of ${length} samples`}
            xLabel="Sample index n"
            yLabel="Amplitude"
            xDomain={bounds.xDomain}
            yDomain={bounds.uY}
            cursor={animCursor}
            height={220}
            series={[
              {
                id: 'u1',
                label: 'Realization 1',
                x: plotN,
                y: plotU1,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.5,
              },
              {
                id: 'u2',
                label: 'Realization 2',
                x: plotN,
                y: plotU2,
                color: SIGNAL_COLORS.received,
                strokeWidth: 1.3,
                opacity: 0.85,
              },
            ]}
          />

          <SignalChart
            testId="exp1-whitenoise-chart"
            title="Independent Zero-Mean White Gaussian Noise w[n]"
            subtitle="Reference communication and sensor noise model · N(0, 1)"
            xLabel="Sample index n"
            yLabel="w[n]"
            xDomain={bounds.xDomain}
            yDomain={bounds.wnY}
            cursor={animCursor}
            height={190}
            series={[
              {
                id: 'wn',
                label: 'White noise w[n]',
                x: plotN,
                y: plotWn,
                color: SIGNAL_COLORS.noise,
                strokeWidth: 1.3,
              },
            ]}
          />

          {/* Numerical Summary Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile
              label="Gaussian R1 Mean / Var"
              value={data.g1Stats.mean.toFixed(3)}
              sublabel={`s² = ${data.g1Stats.variance.toFixed(3)} (theo ${gaussVar.toFixed(2)})`}
            />
            <MetricTile
              label="Gaussian R2 Mean / Var"
              value={data.g2Stats.mean.toFixed(3)}
              sublabel={`s² = ${data.g2Stats.variance.toFixed(3)} (theo ${gaussVar.toFixed(2)})`}
            />
            <MetricTile
              label="Uniform R1 Mean / Var"
              value={data.u1Stats.mean.toFixed(3)}
              sublabel={`s² = ${data.u1Stats.variance.toFixed(3)} (theo ${data.uTheory.variance.toFixed(2)})`}
            />
            <MetricTile
              label="Uniform R2 Mean / Var"
              value={data.u2Stats.mean.toFixed(3)}
              sublabel={`s² = ${data.u2Stats.variance.toFixed(3)} (theo ${data.uTheory.variance.toFixed(2)})`}
            />
          </div>

          <ExperimentGuide
            objective="Generate Gaussian and Uniform discrete-time random signals, inspect their sample waveforms, and compare two independent realizations from the same distribution."
            theory="A random process X[n] defines a family of possible sequences. A single recorded sequence x[n] is one realization. Even when two realizations share identical parameters (mean and variance), their sample-by-sample values differ because each outcome is drawn independently."
            equation="Gaussian: X[n] ~ N(μ, σ²)     |     Uniform: X[n] ~ U(a, b)     |     μ_U = (a + b)/2,   σ_U² = (b − a)² / 12"
            equationCaption="Setting a fixed random seed makes pseudo-random generation reproducible across lab runs and Google Colab."
            controlsDescription="Adjust total length N, plotted window length, random seed, Gaussian mean/variance, and Uniform bounds [a, b]. Click New Realization to increment the seed and draw fresh sequences."
            graphDescription="Top: two independent Gaussian realizations (blue and orange). Middle: two independent Uniform realizations bounded strictly inside [a, b]. Bottom: zero-mean unit-variance white Gaussian noise w[n] (red)."
            expectedObservation="Gaussian samples cluster around μ with occasional tail excursions beyond ±2σ. Uniform samples stay flatly bounded between a and b. Realizations 1 and 2 follow different sample paths while sharing similar averages and spreads."
            actualResult={`N=${length}, seed=${seed} | Gauss R1: μ̂=${data.g1Stats.mean.toFixed(3)}, s²=${data.g1Stats.variance.toFixed(3)} vs R2: μ̂=${data.g2Stats.mean.toFixed(3)}, s²=${data.g2Stats.variance.toFixed(3)} | Unif R1: μ̂=${data.u1Stats.mean.toFixed(3)}, s²=${data.u1Stats.variance.toFixed(3)} vs R2: μ̂=${data.u2Stats.mean.toFixed(3)}, s²=${data.u2Stats.variance.toFixed(3)} | White noise: μ̂=${data.wnStats.mean.toFixed(3)}, s²=${data.wnStats.variance.toFixed(3)}`}
            interpretation="Because each sample is uncertain, engineers cannot predict x[n] exactly like a deterministic cosine. Instead, random signals such as thermal receiver noise and sensor jitter are characterized by statistical parameters that remain consistent across realizations."
          />

          <ColabCodePanel title="Experiment 1 (Random-Signal Generation)" code={EXP1_COLAB_CODE} />
        </div>
      </div>
    </div>
  );
};
