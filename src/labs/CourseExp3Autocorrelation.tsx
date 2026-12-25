import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { SignalChart } from '../components/SignalChart';
import { ColabCodePanel, MetricTile, SliderControl } from '../components/LabUI';
import { ExperimentGuide } from '../components/ExperimentGuide';
import { SIGNAL_COLORS } from '../components/signalColors';
import { AnimationControlsBar, usePlaybackAnimation } from '../components/AnimationControls';
import { computePaddedBounds, progressToCount, slicePrefix } from '../dsp/animation';
import { computeNonNegativeAutocorr, generateAR1Stationary } from '../dsp/radarMath';
import { lagProductBreakdown } from '../dsp/math';
import { EXP3_COLAB_CODE } from '../dsp/colabSnippets';

const DEFAULTS = {
  length: 12000,
  arCoeff: 0.9,
  noiseVar: 1.0,
  maxLag: 40,
  shiftLag: 3,
  mode: 'normalized' as 'biased' | 'normalized',
  seed: 9,
};

export const CourseExp3Autocorrelation: React.FC = () => {
  const [length, setLength] = useState(DEFAULTS.length);
  const [arCoeff, setArCoeff] = useState(DEFAULTS.arCoeff);
  const [noiseVar, setNoiseVar] = useState(DEFAULTS.noiseVar);
  const [maxLag, setMaxLag] = useState(DEFAULTS.maxLag);
  const [shiftLag, setShiftLag] = useState(DEFAULTS.shiftLag);
  const [mode, setMode] = useState<'biased' | 'normalized'>(DEFAULTS.mode);
  const [seed, setSeed] = useState(DEFAULTS.seed);

  const data = useMemo(() => {
    // Discard 500 initial transient samples so AR(1) is wide-sense stationary
    const white = generateAR1Stationary(length, 0.0, noiseVar, seed, 500);
    const arMid = generateAR1Stationary(length, 0.5, noiseVar, seed, 500);
    const arAdj = generateAR1Stationary(length, arCoeff, noiseVar, seed, 500);

    const rWhiteBiased = computeNonNegativeAutocorr(white, maxLag, 'biased');
    const rMidBiased = computeNonNegativeAutocorr(arMid, maxLag, 'biased');
    const rAdjBiased = computeNonNegativeAutocorr(arAdj, maxLag, 'biased');

    const rWhiteNorm = computeNonNegativeAutocorr(white, maxLag, 'normalized');
    const rMidNorm = computeNonNegativeAutocorr(arMid, maxLag, 'normalized');
    const rAdjNorm = computeNonNegativeAutocorr(arAdj, maxLag, 'normalized');

    const lags = rWhiteBiased.lags;
    const theoAdjBiased = lags.map(
      (k) => (noiseVar / Math.max(1e-8, 1 - arCoeff * arCoeff)) * Math.pow(arCoeff, k)
    );
    const theoAdjNorm = lags.map((k) => Math.pow(arCoeff, k));

    const displayWindow = 80;
    const slice = arAdj.slice(0, displayWindow);
    const breakdown = lagProductBreakdown(slice, shiftLag);
    const sliceIdx = Array.from({ length: displayWindow }, (_, i) => i);

    const pick = (arr: number[], k: number) => (k < arr.length ? arr[k] : 0);

    return {
      lags,
      whiteVals: mode === 'normalized' ? rWhiteNorm.values : rWhiteBiased.values,
      midVals: mode === 'normalized' ? rMidNorm.values : rMidBiased.values,
      adjVals: mode === 'normalized' ? rAdjNorm.values : rAdjBiased.values,
      theoVals: mode === 'normalized' ? theoAdjNorm : theoAdjBiased,
      sliceIdx,
      slice,
      delayed: breakdown.delayed,
      shiftRxx: breakdown.rxx,
      shiftOverlap: breakdown.overlapCount,
      tableRows: [
        {
          label: 'White noise (a = 0.0)',
          r0: rWhiteBiased.values[0],
          theoVar: noiseVar,
          rho0: pick(rWhiteNorm.values, 0),
          rho1: pick(rWhiteNorm.values, 1),
          rho5: pick(rWhiteNorm.values, 5),
          rho10: pick(rWhiteNorm.values, 10),
        },
        {
          label: 'AR(1) moderate (a = 0.50)',
          r0: rMidBiased.values[0],
          theoVar: noiseVar / (1 - 0.25),
          rho0: pick(rMidNorm.values, 0),
          rho1: pick(rMidNorm.values, 1),
          rho5: pick(rMidNorm.values, 5),
          rho10: pick(rMidNorm.values, 10),
        },
        {
          label: `AR(1) adjustable (a = ${arCoeff.toFixed(2)})`,
          r0: rAdjBiased.values[0],
          theoVar: noiseVar / Math.max(1e-8, 1 - arCoeff * arCoeff),
          rho0: pick(rAdjNorm.values, 0),
          rho1: pick(rAdjNorm.values, 1),
          rho5: pick(rAdjNorm.values, 5),
          rho10: pick(rAdjNorm.values, 10),
        },
      ],
    };
  }, [length, arCoeff, noiseVar, maxLag, shiftLag, mode, seed]);

  const anim = usePlaybackAnimation({
    durationSec: 7,
    resetKey: `${length}-${arCoeff}-${noiseVar}-${maxLag}-${mode}-${seed}`,
    defaultMode: 'static',
  });

  const bounds = useMemo(() => {
    const xLag: [number, number] = [0, Math.max(1, maxLag)];
    const yLag = computePaddedBounds(
      [data.whiteVals, data.midVals, data.adjVals, data.theoVals],
      { includeZero: true }
    );
    const xShift: [number, number] = [0, Math.max(1, data.sliceIdx.length - 1)];
    const yShift = computePaddedBounds([data.slice]);
    return { xLag, yLag, xShift, yShift };
  }, [data, maxLag]);

  const isAnim = anim.mode === 'animation';
  const visibleLagsCount = isAnim ? progressToCount(anim.progress, data.lags.length, 1) : data.lags.length;
  const activeLag = Math.max(0, visibleLagsCount - 1);
  const plotLags = isAnim ? slicePrefix(data.lags, visibleLagsCount) : data.lags;
  const plotWhite = isAnim ? slicePrefix(data.whiteVals, visibleLagsCount) : data.whiteVals;
  const plotMid = isAnim ? slicePrefix(data.midVals, visibleLagsCount) : data.midVals;
  const plotAdj = isAnim ? slicePrefix(data.adjVals, visibleLagsCount) : data.adjVals;

  const effectiveShiftLag = isAnim ? Math.min(activeLag, 20) : shiftLag;
  const activeBreakdown = useMemo(
    () => (isAnim ? lagProductBreakdown(data.slice, effectiveShiftLag) : null),
    [isAnim, data.slice, effectiveShiftLag]
  );
  const plotDelayed = activeBreakdown ? activeBreakdown.delayed : data.delayed;
  const animCursor = isAnim ? { x: activeLag, label: `k = ${activeLag}` } : null;

  const handleReset = () => {
    setLength(DEFAULTS.length);
    setArCoeff(DEFAULTS.arCoeff);
    setNoiseVar(DEFAULTS.noiseVar);
    setMaxLag(DEFAULTS.maxLag);
    setShiftLag(DEFAULTS.shiftLag);
    setMode(DEFAULTS.mode);
    setSeed(DEFAULTS.seed);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Experiment 3 · Chapter 9 Sections 9.16–9.20
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Autocorrelation Analysis
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Compare independent white noise against correlated AR(1) signals x[n] = a·x[n−1] + w[n]
            (500-sample transient discarded) using the biased (1/N) and normalized ρ_X[k] estimators.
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
              Estimator Convention
            </div>
            <div
              role="radiogroup"
              aria-label="Autocorrelation estimator convention"
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
            >
              {(['normalized', 'biased'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  role="radio"
                  aria-checked={mode === opt}
                  onClick={() => setMode(opt)}
                  className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                    mode === opt
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {opt === 'normalized' ? 'Normalized ρ[k]' : 'Biased R̂[k]'}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Mean removed before correlation. Biased divides by N; normalized divides by R̂[0].
            </p>
          </div>

          <SliderControl
            id="exp3-a"
            label="AR(1) coefficient a"
            value={arCoeff}
            min={0.1}
            max={0.95}
            step={0.05}
            format={(v) => v.toFixed(2)}
            onChange={setArCoeff}
            helper="Requires |a| < 1 for stationarity."
          />
          <SliderControl
            id="exp3-length"
            label="Sample length N"
            value={length}
            min={2000}
            max={12000}
            step={1000}
            onChange={setLength}
          />
          <SliderControl
            id="exp3-var"
            label="Innovation variance σ_w²"
            value={noiseVar}
            min={0.25}
            max={3.0}
            step={0.25}
            format={(v) => v.toFixed(2)}
            onChange={setNoiseVar}
          />
          <SliderControl
            id="exp3-maxlag"
            label="Max lag k"
            value={maxLag}
            min={15}
            max={80}
            step={5}
            onChange={setMaxLag}
          />
          <SliderControl
            id="exp3-seed"
            label="Random seed"
            value={seed}
            min={1}
            max={100}
            step={1}
            onChange={setSeed}
          />

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Lag-Shift Demonstration
            </h3>
            <SliderControl
              id="exp3-shift"
              label="Delay lag k"
              value={shiftLag}
              min={0}
              max={20}
              step={1}
              unit="samples"
              onChange={setShiftLag}
              helper={
                isAnim
                  ? `Animation drives shift plot at k = ${effectiveShiftLag} (slider sets Static View)`
                  : `Overlap: ${data.shiftOverlap} samples · Slice R̂[${shiftLag}] = ${data.shiftRxx.toFixed(3)}`
              }
            />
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
            positionLabel={`Lag k = ${activeLag} / ${maxLag}`}
            helperText="Shift plot tracks k up to 20"
            testIdPrefix="exp3"
          />

          <SignalChart
            testId="exp3-autocorr-chart"
            title={
              mode === 'normalized'
                ? 'Normalized Autocorrelation ρ_X[k] = R_X[k] / R_X[0]'
                : 'Biased Autocorrelation R̂_X[k] = (1/N) Σ x[n]x[n−k]'
            }
            subtitle={`White noise (a = 0.0) vs AR(1) (a = 0.50 & a = ${arCoeff.toFixed(2)}) · N = ${length.toLocaleString()}, burn-in = 500`}
            xLabel="Lag k (samples)"
            yLabel={mode === 'normalized' ? 'ρ_X[k]' : 'R̂_X[k]'}
            xDomain={bounds.xLag}
            yDomain={bounds.yLag}
            cursor={animCursor}
            height={270}
            series={[
              {
                id: 'white',
                label: 'White (a = 0.0)',
                x: plotLags,
                y: plotWhite,
                color: SIGNAL_COLORS.whiteRef,
                strokeWidth: 1.6,
              },
              {
                id: 'arMid',
                label: 'AR(1) (a = 0.50)',
                x: plotLags,
                y: plotMid,
                color: SIGNAL_COLORS.arMid,
                strokeWidth: 1.75,
              },
              {
                id: 'arAdj',
                label: `AR(1) (a = ${arCoeff.toFixed(2)})`,
                x: plotLags,
                y: plotAdj,
                color: SIGNAL_COLORS.arHigh,
                strokeWidth: 2,
              },
              {
                id: 'theo',
                label: `Theory (${arCoeff.toFixed(2)}^k)`,
                x: data.lags,
                y: data.theoVals,
                color: SIGNAL_COLORS.theory,
                dashed: true,
                strokeWidth: 1.5,
              },
            ]}
          />

          <SignalChart
            testId="exp3-lagshift-chart"
            title={`Original Signal Waveform x[n] vs Shifted Copy x[n − ${effectiveShiftLag}]`}
            subtitle={`AR(1) signal with a = ${arCoeff.toFixed(2)} (first 80 samples) · Lag 0 gives exact alignment & maximum autocorrelation`}
            xLabel="Sample index n"
            yLabel="Amplitude"
            xDomain={bounds.xShift}
            yDomain={bounds.yShift}
            height={210}
            series={[
              {
                id: 'orig',
                label: 'Original x[n]',
                x: data.sliceIdx,
                y: data.slice,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.6,
              },
              {
                id: 'delayed',
                label: `Shifted x[n − ${effectiveShiftLag}]`,
                x: data.sliceIdx,
                y: plotDelayed,
                color: SIGNAL_COLORS.noise,
                dashed: true,
                strokeWidth: 1.5,
              },
            ]}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile
              label="White Zero-Lag ρ[0] (Max)"
              value={data.tableRows[0].rho0.toFixed(3)}
              sublabel={`R̂[0] = ${data.tableRows[0].r0.toFixed(3)} · ρ[1] = ${data.tableRows[0].rho1.toFixed(3)}`}
            />
            <MetricTile
              label="AR(0.5) Zero-Lag R̂[0]"
              value={data.tableRows[1].r0.toFixed(3)}
              sublabel={`ρ[1] = ${data.tableRows[1].rho1.toFixed(3)} · ρ[5] = ${data.tableRows[1].rho5.toFixed(3)}`}
            />
            <MetricTile
              label={`AR(${arCoeff.toFixed(2)}) Zero-Lag R̂[0]`}
              value={data.tableRows[2].r0.toFixed(3)}
              sublabel={`Max ρ[0] = ${data.tableRows[2].rho0.toFixed(3)} · Theo ${data.tableRows[2].theoVar.toFixed(3)}`}
            />
            <MetricTile
              label={`AR(${arCoeff.toFixed(2)}) ${mode === 'normalized' ? 'Max |ρ[k≥1]|' : 'Max |R̂[k≥1]|'}`}
              value={Math.max(...data.adjVals.slice(1).map(Math.abs)).toFixed(3)}
              sublabel={`ρ[1] = ${data.tableRows[2].rho1.toFixed(3)} · ρ[10] = ${data.tableRows[2].rho10.toFixed(3)}`}
            />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Lag 0 vs Nonzero Lags Summary
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-semibold">Process</th>
                    <th className="py-2.5 px-3 font-semibold">R̂[0] (Power)</th>
                    <th className="py-2.5 px-3 font-semibold">Theo Var</th>
                    <th className="py-2.5 px-3 font-semibold">ρ[0]</th>
                    <th className="py-2.5 px-3 font-semibold">ρ[1]</th>
                    <th className="py-2.5 px-3 font-semibold">ρ[5]</th>
                    <th className="py-2.5 px-4 font-semibold">ρ[10]</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {data.tableRows.map((row) => (
                    <tr key={row.label}>
                      <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-slate-100">
                        {row.label}
                      </td>
                      <td className="py-2.5 px-3">{row.r0.toFixed(4)}</td>
                      <td className="py-2.5 px-3">{row.theoVar.toFixed(4)}</td>
                      <td className="py-2.5 px-3">{row.rho0.toFixed(4)}</td>
                      <td className="py-2.5 px-3">{row.rho1.toFixed(4)}</td>
                      <td className="py-2.5 px-3">{row.rho5.toFixed(4)}</td>
                      <td className="py-2.5 px-4">{row.rho10.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <ExperimentGuide
            objective="Compare the autocorrelation of independent white noise against first-order correlated AR(1) random signals and explain the difference between lag 0 and nonzero lags."
            theory="Autocorrelation R_X[k] = E{X[n]X[n−k]} measures how strongly a signal resembles a delayed copy of itself. At lag k = 0, R_X[0] = E{X²[n]} equals average power (variance for zero-mean processes). Normalized ρ_X[k] = R_X[k]/R_X[0] fixes ρ_X[0] = 1 so processes of different power can be compared directly."
            equation="x[n] = a·x[n − 1] + w[n]     |     R̂_X[k] = (1/N) Σ x[n]·x[n − k]     |     ρ_X[k] = R_X[k] / R_X[0] ≈ a^|k|"
            equationCaption="Sample mean is subtracted before computing R̂_X[k]. First 500 AR(1) samples are discarded as transient burn-in."
            controlsDescription="Switch between normalized ρ_X[k] and biased R̂_X[k], adjust AR(1) coefficient a, sample length N, innovation variance σ_w², max lag, and the interactive delay lag k for the shift plot."
            graphDescription="Top: autocorrelation curves for white noise (blue), AR(1) a = 0.50 (teal), adjustable AR(1) (purple), and theoretical decay (dashed slate). Bottom: time-domain alignment of x[n] (blue) and x[n − k] (red dashed)."
            expectedObservation="White noise drops from 1.0 at lag 0 straight down to tiny fluctuations around 0 at all nonzero lags. Larger a creates a slower exponential decay because each sample carries stronger memory of previous samples."
            actualResult={`N=${length}, seed=${seed} | White: ρ[1]=${data.tableRows[0].rho1.toFixed(4)} | AR(0.5): R̂[0]=${data.tableRows[1].r0.toFixed(3)}, ρ[1]=${data.tableRows[1].rho1.toFixed(4)}, ρ[5]=${data.tableRows[1].rho5.toFixed(4)} | AR(${arCoeff.toFixed(2)}): R̂[0]=${data.tableRows[2].r0.toFixed(3)}, ρ[1]=${data.tableRows[2].rho1.toFixed(4)}, ρ[10]=${data.tableRows[2].rho10.toFixed(4)}`}
            interpretation="Finite sample lengths cause small nonzero ripples even for ideal white noise. Temporal correlation in the time domain directly determines how signal power concentrates across frequency in Experiment 4."
          />

          <ColabCodePanel title="Experiment 3 (Autocorrelation Analysis)" code={EXP3_COLAB_CODE} />
        </div>
      </div>
    </div>
  );
};
