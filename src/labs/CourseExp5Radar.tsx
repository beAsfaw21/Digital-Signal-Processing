import React, { useMemo, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { SignalChart } from '../components/SignalChart';
import { AnimationControlsBar, usePlaybackAnimation } from '../components/AnimationControls';
import { ColabCodePanel, MetricTile, SliderControl } from '../components/LabUI';
import { ExperimentGuide } from '../components/ExperimentGuide';
import { SIGNAL_COLORS } from '../components/signalColors';
import { computePaddedBounds, progressToCount, slicePrefix } from '../dsp/animation';
import {
  rangeResolutionM,
  runRadarNoiseSweep,
  simulateRadarScenario,
  type RadarPulseType,
} from '../dsp/radarMath';
import { EXP5_COLAB_CODE } from '../dsp/colabSnippets';

const FS_OPTIONS_MHZ = [5, 10, 20, 40] as const;

const DEFAULTS = {
  targetCount: 2 as 1 | 2,
  target1DistM: 3000,
  target1Amp: 0.9,
  target2DistM: 6750,
  target2Amp: 0.65,
  noiseVar: 0.04,
  fsMHz: 10,
  pulseType: 'sinusoid' as RadarPulseType,
  seed: 9,
};

export const CourseExp5Radar: React.FC = () => {
  const [targetCount, setTargetCount] = useState<1 | 2>(DEFAULTS.targetCount);
  const [target1DistM, setTarget1DistM] = useState(DEFAULTS.target1DistM);
  const [target1Amp, setTarget1Amp] = useState(DEFAULTS.target1Amp);
  const [target2DistM, setTarget2DistM] = useState(DEFAULTS.target2DistM);
  const [target2Amp, setTarget2Amp] = useState(DEFAULTS.target2Amp);
  const [noiseVar, setNoiseVar] = useState(DEFAULTS.noiseVar);
  const [fsMHz, setFsMHz] = useState(DEFAULTS.fsMHz);
  const [pulseType, setPulseType] = useState<RadarPulseType>(DEFAULTS.pulseType);
  const [seed, setSeed] = useState(DEFAULTS.seed);

  const fsHz = fsMHz * 1e6;
  const simLength = 1000;
  const pulseSamples = 40;
  const maxSafeRangeM = useMemo(
    () => Math.floor(((simLength - pulseSamples - 20) * rangeResolutionM(fsHz)) / 100) * 100,
    [fsHz]
  );

  const simParams = useMemo(() => {
    const targets = [
      { id: 1, distanceM: Math.min(target1DistM, maxSafeRangeM), amplitude: target1Amp },
      ...(targetCount === 2
        ? [{ id: 2, distanceM: Math.min(target2DistM, maxSafeRangeM), amplitude: target2Amp }]
        : []),
    ];
    return {
      length: simLength,
      fsHz,
      pulseType,
      pulseSamples,
      pulseCycles: 6,
      noiseVariance: noiseVar,
      seed,
      targets,
    };
  }, [targetCount, target1DistM, target1Amp, target2DistM, target2Amp, noiseVar, fsHz, pulseType, seed, maxSafeRangeM]);

  const result = useMemo(() => simulateRadarScenario(simParams), [simParams]);
  const sweep = useMemo(() => runRadarNoiseSweep(simParams, [0.02, 0.25, 2.5]), [simParams]);

  const anim = usePlaybackAnimation({
    durationSec: 7,
    resetKey: `${targetCount}-${target1DistM}-${target1Amp}-${target2DistM}-${target2Amp}-${noiseVar}-${fsMHz}-${pulseType}-${seed}`,
    defaultMode: 'static',
  });

  const isAnim = anim.mode === 'animation';
  const totalSamples = result.samples.length;
  const totalLags = result.lags.length;
  const visibleSampleCount = isAnim ? progressToCount(anim.progress, totalSamples, 1) : totalSamples;
  const visibleLagCount = isAnim ? progressToCount(anim.progress, totalLags, 1) : totalLags;

  const plotSamples = isAnim ? slicePrefix(result.samples, visibleSampleCount) : result.samples;
  const plotRx = isAnim ? slicePrefix(result.rx, visibleSampleCount) : result.rx;
  const plotNoise = isAnim ? slicePrefix(result.noise, visibleSampleCount) : result.noise;
  const plotLags = isAnim ? slicePrefix(result.lags, visibleLagCount) : result.lags;
  const plotCorr = isAnim ? slicePrefix(result.correlation, visibleLagCount) : result.correlation;

  const activeSample = plotSamples[plotSamples.length - 1] ?? 0;
  const activeLag = plotLags[plotLags.length - 1] ?? 0;

  const rxYDomain = useMemo(() => computePaddedBounds([result.rx]), [result.rx]);
  const noiseYDomain = useMemo(() => computePaddedBounds([result.noise]), [result.noise]);
  const xcorrYDomain = useMemo(
    () =>
      computePaddedBounds(
        [result.correlation, [result.detectionThreshold, 0]],
        { includeZero: true, padTop: 0.14, padBottom: 0.12 }
      ),
    [result.correlation, result.detectionThreshold]
  );

  const visibleMarkers = (
    isAnim
      ? result.detections.filter((d) => d.estimatedDelaySamples <= activeLag)
      : result.detections
  ).map((d) => ({
    x: d.estimatedDelaySamples,
    label: `T${d.targetId}: k=${d.estimatedDelaySamples} (${d.estimatedDistanceM.toFixed(0)} m)`,
    color: d.detected ? SIGNAL_COLORS.correlation : SIGNAL_COLORS.noise,
    dashed: true,
  }));

  const detectedCount = result.detections.filter((d) => d.detected).length;
  const primaryDet = result.detections[0];

  const interpretationText = useMemo(() => {
    if (detectedCount === result.detections.length) {
      return `At SNR = ${result.snrDb.toFixed(1)} dB (σ_w² = ${noiseVar.toFixed(2)}), cross-correlation cleanly locates ${
        targetCount === 1 ? 'the target' : 'both targets'
      } above the threshold (${result.detectionThreshold.toFixed(4)}). Even when the raw received echo looks noisy, summing aligned products x[n]·y[n−k] reinforces the known pulse while averaging zero-mean random noise.`;
    }
    if (detectedCount > 0) {
      return `At SNR = ${result.snrDb.toFixed(1)} dB, ${detectedCount} of ${result.detections.length} targets exceeded the detection threshold. The weaker or noisier echo is masked by random correlation ripples. Lowering noise variance or increasing reflection amplitude restores clear peak separation.`;
    }
    return `At SNR = ${result.snrDb.toFixed(1)} dB (σ_w² = ${noiseVar.toFixed(2)}), no target echo cleared the threshold reliably. Excessive random noise pushes false correlation peaks close to or above the true echo peak.`;
  }, [detectedCount, result.detections.length, result.snrDb, result.detectionThreshold, noiseVar, targetCount]);

  const handleReset = () => {
    setTargetCount(DEFAULTS.targetCount);
    setTarget1DistM(DEFAULTS.target1DistM);
    setTarget1Amp(DEFAULTS.target1Amp);
    setTarget2DistM(DEFAULTS.target2DistM);
    setTarget2Amp(DEFAULTS.target2Amp);
    setNoiseVar(DEFAULTS.noiseVar);
    setFsMHz(DEFAULTS.fsMHz);
    setPulseType(DEFAULTS.pulseType);
    setSeed(DEFAULTS.seed);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Experiment 5 · Independent Investigation · Chapter 9 Sections 9.23–9.30 &amp; 9.57.4
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Radar Target Detection Using Cross-Correlation
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Estimate round-trip echo delay and target range from a noisy received waveform using
            y[n] = Σ A_i·x[n − n_i] + w[n] and cross-correlation R_xy[k].
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            New Noise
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
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Number of Targets
            </div>
            <div
              role="radiogroup"
              aria-label="Number of radar targets"
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
            >
              {([1, 2] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  role="radio"
                  aria-checked={targetCount === cnt}
                  onClick={() => setTargetCount(cnt)}
                  className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    targetCount === cnt
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {cnt === 1 ? '1 Target' : '2 Targets'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Target 1 Echo
            </h3>
            <SliderControl
              id="radar-t1-dist"
              label="Distance R₁"
              value={Math.min(target1DistM, maxSafeRangeM)}
              min={600}
              max={Math.max(1200, maxSafeRangeM)}
              step={150}
              unit="m"
              onChange={setTarget1DistM}
            />
            <SliderControl
              id="radar-t1-amp"
              label="Amplitude A₁"
              value={target1Amp}
              min={0.15}
              max={1.2}
              step={0.05}
              format={(v) => v.toFixed(2)}
              onChange={setTarget1Amp}
            />
          </div>

          {targetCount === 2 && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Target 2 Echo
              </h3>
              <SliderControl
                id="radar-t2-dist"
                label="Distance R₂"
                value={Math.min(target2DistM, maxSafeRangeM)}
                min={600}
                max={Math.max(1200, maxSafeRangeM)}
                step={150}
                unit="m"
                onChange={setTarget2DistM}
              />
              <SliderControl
                id="radar-t2-amp"
                label="Amplitude A₂"
                value={target2Amp}
                min={0.15}
                max={1.2}
                step={0.05}
                format={(v) => v.toFixed(2)}
                onChange={setTarget2Amp}
              />
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Channel &amp; Receiver
            </h3>
            <SliderControl
              id="radar-noise"
              label="Noise variance σ_w²"
              value={noiseVar}
              min={0.01}
              max={3.0}
              step={0.01}
              format={(v) => v.toFixed(2)}
              onChange={setNoiseVar}
              helper={`Received SNR = ${result.snrDb.toFixed(1)} dB`}
            />

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Sampling frequency fs
              </div>
              <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {FS_OPTIONS_MHZ.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setFsMHz(m)}
                    className={`py-1.5 text-[11px] font-mono font-semibold rounded-md cursor-pointer ${
                      fsMHz === m
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {m}M
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Range step ΔR = c / (2·fs) = {result.rangeResolutionM.toFixed(2)} m/sample
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Transmitted pulse x[n]
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {(
                  [
                    { id: 'sinusoid', label: 'Sinusoid Burst' },
                    { id: 'hann-pulse', label: 'Hann Pulse' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPulseType(p.id)}
                    className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      pulseType === p.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <SliderControl
              id="radar-seed"
              label="Random seed"
              value={seed}
              min={1}
              max={100}
              step={1}
              onChange={setSeed}
            />
          </div>
        </aside>

        <div className="space-y-4 min-w-0">
          <AnimationControlsBar
            testIdPrefix="exp5c"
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
            positionLabel={`Lag k = ${activeLag} / ${result.lags[result.lags.length - 1] ?? 0}`}
            helperText="Echo and cross-correlation sweep across range lag"
          />

          {/* Required 4 color-coded signals */}
          <SignalChart
            testId="radar-tx-chart"
            title="1. Transmitted Radar Pulse x[n] (Blue — Reference Template)"
            subtitle={`${pulseType === 'sinusoid' ? 'Hann-windowed sinusoidal burst' : 'Smooth single-lobe Hann pulse'} · ${pulseSamples} samples · fs = ${fsMHz} MHz`}
            xLabel="Sample index n"
            yLabel="Amplitude"
            height={175}
            series={[
              {
                id: 'tx',
                label: 'Transmitted x[n]',
                x: result.samples,
                y: result.tx,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.7,
              },
            ]}
          />

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <SignalChart
              testId="radar-rx-chart"
              title="2. Received Noisy Echo y[n] (Orange)"
              subtitle={`y[n] = echo + noise · SNR = ${result.snrDb.toFixed(1)} dB`}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={200}
              xDomain={[0, Math.max(1, totalSamples - 1)]}
              yDomain={rxYDomain}
              cursor={
                isAnim
                  ? {
                      x: activeSample,
                      label: `n=${activeSample}`,
                      color: SIGNAL_COLORS.received,
                    }
                  : null
              }
              series={[
                {
                  id: 'rx',
                  label: 'Received y[n]',
                  x: plotSamples,
                  y: plotRx,
                  color: SIGNAL_COLORS.received,
                  strokeWidth: 1.35,
                },
              ]}
            />

            <SignalChart
              testId="radar-noise-chart"
              title="3. Additive White Gaussian Noise w[n] (Red)"
              subtitle={`Zero-mean Gaussian · σ_w² = ${noiseVar.toFixed(2)}`}
              xLabel="Sample index n"
              yLabel="w[n]"
              height={200}
              xDomain={[0, Math.max(1, totalSamples - 1)]}
              yDomain={noiseYDomain}
              cursor={
                isAnim
                  ? {
                      x: activeSample,
                      label: `n=${activeSample}`,
                      color: SIGNAL_COLORS.noise,
                    }
                  : null
              }
              series={[
                {
                  id: 'noise',
                  label: 'Noise w[n]',
                  x: plotSamples,
                  y: plotNoise,
                  color: SIGNAL_COLORS.noise,
                  strokeWidth: 1.25,
                },
              ]}
            />
          </div>

          <SignalChart
            testId="radar-xcorr-chart"
            title="4. Cross-Correlation R_xy[k] (Purple) — Target Peak & Delay Detection"
            subtitle={`Peak lag k gives round-trip delay τ = k / fs and distance R = c·τ / 2 (c = 3 × 10⁸ m/s)`}
            xLabel="Lag k (samples)"
            yLabel="R_xy[k]"
            height={265}
            xDomain={[result.lags[0] ?? 0, result.lags[result.lags.length - 1] ?? 1]}
            yDomain={xcorrYDomain}
            cursor={
              isAnim
                ? {
                    x: activeLag,
                    label: `k=${activeLag}`,
                    color: SIGNAL_COLORS.correlation,
                  }
                : null
            }
            markers={visibleMarkers}
            series={[
              {
                id: 'xcorr',
                label: 'Cross-correlation R_xy[k]',
                x: plotLags,
                y: plotCorr,
                color: SIGNAL_COLORS.correlation,
                strokeWidth: 1.85,
              },
              {
                id: 'threshold',
                label: 'Detection threshold',
                x: result.lags,
                y: result.lags.map(() => result.detectionThreshold),
                color: SIGNAL_COLORS.noise,
                dashed: true,
                strokeWidth: 1.25,
                opacity: 0.8,
              },
            ]}
          />

          {/* Summary KPI tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile
              label="Primary Peak Delay"
              value={String(primaryDet?.estimatedDelaySamples ?? result.fullPeakLag)}
              unit="samples"
              sublabel={`τ = ${((primaryDet?.estimatedDelaySec ?? 0) * 1e6).toFixed(2)} µs`}
            />
            <MetricTile
              label="Estimated Distance R₁"
              value={(primaryDet?.estimatedDistanceM ?? 0).toFixed(0)}
              unit="m"
              sublabel={`True: ${(primaryDet?.trueDistanceM ?? 0).toFixed(0)} m`}
            />
            <MetricTile
              label="Received SNR"
              value={result.snrDb.toFixed(1)}
              unit="dB"
              tone={result.snrDb >= 0 ? 'positive' : 'warning'}
              sublabel={`σ_w² = ${noiseVar.toFixed(2)}`}
            />
            <MetricTile
              label="Range Resolution ΔR"
              value={result.rangeResolutionM.toFixed(1)}
              unit="m/sample"
              sublabel={`fs = ${fsMHz} MHz`}
            />
          </div>

          {/* Target Detection Table */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Target Delay &amp; Range Estimation Results
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-semibold">Target</th>
                    <th className="py-2.5 px-3 font-semibold">True Delay / Range</th>
                    <th className="py-2.5 px-3 font-semibold">Est. Delay (samples / µs)</th>
                    <th className="py-2.5 px-3 font-semibold">Est. Range (m)</th>
                    <th className="py-2.5 px-3 font-semibold">Error (m)</th>
                    <th className="py-2.5 px-3 font-semibold">Peak R_xy</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {result.detections.map((d) => (
                    <tr key={d.targetId}>
                      <td className="py-2.5 px-4 font-sans font-semibold text-slate-900 dark:text-slate-100">
                        Target {d.targetId}
                      </td>
                      <td className="py-2.5 px-3">
                        {d.trueDelaySamples} / {d.trueDistanceM.toFixed(0)} m
                      </td>
                      <td className="py-2.5 px-3">
                        {d.estimatedDelaySamples} / {(d.estimatedDelaySec * 1e6).toFixed(2)} µs
                      </td>
                      <td className="py-2.5 px-3">{d.estimatedDistanceM.toFixed(0)} m</td>
                      <td className="py-2.5 px-3">{d.distanceErrorM.toFixed(1)} m</td>
                      <td className="py-2.5 px-3">{d.peakCorrelation.toFixed(4)}</td>
                      <td
                        className={`py-2.5 px-4 font-sans font-semibold ${
                          d.detected
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {d.detected ? 'Detected' : 'Missed'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Automatic interpretation */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-4 py-3">
            <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Automatic Interpretation
            </h4>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {interpretationText}
            </p>
          </div>

          {/* Automatic Low / Medium / High Noise Comparison */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Noise-Level Comparison (Target 1: Low / Medium / High Noise)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Holds transmitted pulse, Target 1 range ({result.truth[0]?.trueDistanceM.toFixed(0)} m),
                and sampling rate ({fsMHz} MHz) fixed while sweeping noise variance σ_w².
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                    <th className="py-2 px-4 font-semibold">Condition</th>
                    <th className="py-2 px-3 font-semibold">Noise Var σ_w²</th>
                    <th className="py-2 px-3 font-semibold">SNR (dB)</th>
                    <th className="py-2 px-3 font-semibold">Peak Lag k</th>
                    <th className="py-2 px-3 font-semibold">Peak R_xy</th>
                    <th className="py-2 px-3 font-semibold">Est. Range / Error</th>
                    <th className="py-2 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {sweep.map((row) => (
                    <tr key={row.level}>
                      <td className="py-2 px-4 font-sans font-medium text-slate-900 dark:text-slate-100">
                        {row.level}
                      </td>
                      <td className="py-2 px-3">{row.noiseVariance.toFixed(2)}</td>
                      <td className="py-2 px-3">{row.snrDb.toFixed(1)} dB</td>
                      <td className="py-2 px-3">{row.peakLag}</td>
                      <td className="py-2 px-3">{row.peakValue.toFixed(4)}</td>
                      <td className="py-2 px-3">
                        {row.estimatedDistanceM.toFixed(0)} m ({row.distanceErrorM.toFixed(0)} m)
                      </td>
                      <td
                        className={`py-2 px-4 font-sans font-semibold ${
                          row.detected
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {row.detected ? 'Detected' : 'Missed'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 border-t border-slate-100 dark:border-slate-800">
              {sweep.map((row) => (
                <SignalChart
                  key={row.level}
                  title={`${row.level} (${row.snrDb.toFixed(1)} dB)`}
                  subtitle={`σ_w² = ${row.noiseVariance.toFixed(2)} · ${row.detected ? 'Detected' : 'Missed'}`}
                  xLabel="Lag k"
                  yLabel="R_xy[k]"
                  height={160}
                  markers={[
                    {
                      x: row.peakLag,
                      label: `k=${row.peakLag}`,
                      color: row.detected ? SIGNAL_COLORS.correlation : SIGNAL_COLORS.noise,
                      dashed: true,
                    },
                  ]}
                  series={[
                    {
                      id: `cc-${row.level}`,
                      label: 'R_xy[k]',
                      x: row.lags,
                      y: row.correlation,
                      color: SIGNAL_COLORS.correlation,
                      strokeWidth: 1.5,
                    },
                  ]}
                />
              ))}
            </div>
          </section>

          {/* Honest Limitations & Extension */}
          <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-5 py-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Model Limitations &amp; Proposed Extension
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              This simulation is intentionally limited to the introductory Chapter 9 random-signal
              and cross-correlation echo model. It assumes stationary targets, a single known pulse,
              additive white Gaussian noise, and a simple MAD-based threshold. It does not model
              Doppler frequency shifts, multipath clutter, attenuation with 1/R⁴ path loss, antenna
              beam patterns, CFAR detection, or radar imaging. A practical extension would average
              multiple coherent pulse returns to raise SNR by √M before peak detection.
            </p>
          </section>

          <ExperimentGuide
            objective="Detect one or two simulated radar targets buried in additive white Gaussian noise by cross-correlating the received signal with the known transmitted pulse and estimating target range."
            theory="Cross-correlation R_xy[k] slides the known transmitted waveform x[n] across the noisy received sequence y[n]. Uncorrelated noise averages down across the pulse duration, while delayed target echoes add constructively to create sharp peaks at k = n_i."
            equation="y[n] = Σ A_i·x[n − n_i] + w[n]     |     R_xy[k] = (1/N) Σ y[n]·x[n − k]     |     R = c·τ / 2,   τ = k / fs"
            equationCaption="Range quantization step is ΔR = c / (2·fs), where c = 3 × 10⁸ m/s is the speed of light."
            controlsDescription="Select 1 or 2 targets, adjust target distances and reflection amplitudes, sweep noise variance σ_w², change sampling rate fs (5–40 MHz), choose the transmitted pulse shape, or regenerate noise with a new seed."
            graphDescription="Blue: transmitted pulse x[n]. Orange: received echo plus noise y[n]. Red: additive Gaussian noise w[n]. Purple: cross-correlation R_xy[k] with dashed red threshold and peak markers."
            expectedObservation="At low and medium noise, distinct purple peaks align directly with the true sample delays n_i even when the orange echo looks noisy. At very high noise, background ripples grow and detection errors or misses appear."
            actualResult={`SNR=${result.snrDb.toFixed(1)} dB, ΔR=${result.rangeResolutionM.toFixed(1)} m | ${result.detections
              .map(
                (d) =>
                  `T${d.targetId}: true ${d.trueDistanceM.toFixed(0)} m, est ${d.estimatedDistanceM.toFixed(
                    0
                  )} m (err ${d.distanceErrorM.toFixed(0)} m, ${d.detected ? 'Detected' : 'Missed'})`
              )
              .join(' | ')}`}
            interpretation={interpretationText}
          />

          <ColabCodePanel title="Experiment 5 (Radar Cross-Correlation)" code={EXP5_COLAB_CODE} />
        </div>
      </div>
    </div>
  );
};
