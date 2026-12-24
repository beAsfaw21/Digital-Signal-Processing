import React, { useEffect, useMemo, useState } from 'react';
import {
  generateGaussianWhite,
  generateUniformRange,
  uniformRangeTheory,
} from '../dsp/prng';
import { computeStats, computeHistogram } from '../dsp/math';
import { buildColabInv1 } from '../dsp/colabSnippets';
import { SignalChart } from '../components/SignalChart';
import { SIGNAL_COLORS } from '../components/signalColors';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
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

const DEFAULT_GEN = {
  n: 200,
  gaussMean: 0.0,
  gaussVar: 1.0,
  uLow: -2.0,
  uHigh: 2.0,
  seed1: 42,
  seed2: 108,
  compareDist: 'gaussian' as 'gaussian' | 'uniform',
};

export const GenerationLab: React.FC = () => {
  const {
    recording,
    activeSamples,
    mixedAudio,
    noiseConfig,
    updateNoiseConfig,
    setExp1Snapshot,
  } = useAudioLab();
  const [mode, setMode] = useState<LearningMode>('experiment');
  const [params, setParams] = useState(DEFAULT_GEN);

  const handleReset = () => setParams(DEFAULT_GEN);
  const handleNewRealization = () =>
    setParams((p) => ({
      ...p,
      seed1: ((p.seed1 * 1664525 + 1013904223) % 9999) + 1,
      seed2: ((p.seed2 * 22695477 + 1) % 9999) + 1,
    }));

  const safeLow = Math.min(params.uLow, params.uHigh - 0.5);
  const safeHigh = Math.max(params.uHigh, safeLow + 0.5);

  const data = useMemo(() => {
    const { n, gaussMean, gaussVar, seed1, seed2 } = params;
    const gauss1 = generateGaussianWhite(n, gaussVar, seed1, gaussMean);
    const gauss2 = generateGaussianWhite(n, gaussVar, seed2, gaussMean);
    const unif1 = generateUniformRange(n, safeLow, safeHigh, seed1);
    const unif2 = generateUniformRange(n, safeLow, safeHigh, seed2);

    const g1Stats = computeStats(gauss1);
    const g2Stats = computeStats(gauss2);
    const u1Stats = computeStats(unif1);
    const u2Stats = computeStats(unif2);
    const uTheo = uniformRangeTheory(safeLow, safeHigh);

    const nAxis = Array.from({ length: n }, (_, i) => i);
    const gaussStd = Math.sqrt(Math.max(0, gaussVar));

    // Compute sample correlation between two independent realizations (should be ~ 0)
    let crossSum = 0;
    for (let i = 0; i < n; i++) {
      const a = params.compareDist === 'gaussian' ? gauss1[i] - g1Stats.mean : unif1[i] - u1Stats.mean;
      const b = params.compareDist === 'gaussian' ? gauss2[i] - g2Stats.mean : unif2[i] - u2Stats.mean;
      crossSum += a * b;
    }
    const denom =
      Math.sqrt(
        (params.compareDist === 'gaussian' ? g1Stats.variance * g2Stats.variance : u1Stats.variance * u2Stats.variance)
      ) * Math.max(1, n - 1);
    const corrBetween = denom > 1e-12 ? crossSum / denom : 0;
    const h1 = computeHistogram(params.compareDist === 'gaussian' ? gauss1 : unif1, 18);
    const h2 = computeHistogram(params.compareDist === 'gaussian' ? gauss2 : unif2, 18);

    return {
      nAxis,
      gauss1,
      gauss2,
      unif1,
      unif2,
      g1Stats,
      g2Stats,
      u1Stats,
      u2Stats,
      uTheo,
      gaussStd,
      corrBetween,
      h1,
      h2,
    };
  }, [params, safeLow, safeHigh]);

  useEffect(() => {
    const isG = params.compareDist === 'gaussian';
    setExp1Snapshot({
      distribution: params.compareDist,
      n: params.n,
      mean: isG ? params.gaussMean : data.uTheo.mean,
      variance: isG ? params.gaussVar : data.uTheo.variance,
      r1Mean: isG ? data.g1Stats.mean : data.u1Stats.mean,
      r1Var: isG ? data.g1Stats.variance : data.u1Stats.variance,
      r2Mean: isG ? data.g2Stats.mean : data.u2Stats.mean,
      r2Var: isG ? data.g2Stats.variance : data.u2Stats.variance,
      seed: params.seed1,
    });
  }, [params, data, setExp1Snapshot]);

  const audioPreviewLen = Math.min(400, activeSamples.length);
  const audioPreviewX = useMemo(
    () => Array.from({ length: audioPreviewLen }, (_, i) => i),
    [audioPreviewLen]
  );
  const audioPreviewOrig = useMemo(
    () => Array.from(activeSamples.subarray(0, audioPreviewLen)),
    [activeSamples, audioPreviewLen]
  );
  const audioPreviewNoisy = useMemo(
    () => Array.from(mixedAudio.noisy.subarray(0, audioPreviewLen)),
    [mixedAudio.noisy, audioPreviewLen]
  );

  const colabCode = useMemo(
    () =>
      buildColabInv1({
        n: params.n,
        gaussMean: params.gaussMean,
        gaussVar: params.gaussVar,
        uLow: safeLow,
        uHigh: safeHigh,
        seed1: params.seed1,
        seed2: params.seed2,
      }),
    [params, safeLow, safeHigh]
  );

  return (
    <section className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Investigation 1 · Group 9 Random Signals
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Random-Signal Generation
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl text-balance">
            Generate reproducible Gaussian and uniform discrete-time random signals and observe why independent realizations differ even when drawn from identical probability distributions.
          </p>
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
              Random Processes vs. Realizations
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              A <strong>random process</strong> is a mathematical rule describing the distribution of amplitudes at every sample index <span className="font-mono">n</span>. Each time you run the generator with a different seed, you obtain a single concrete waveform called a <strong>realization</strong>. Two independent realizations share the same theoretical mean and variance, yet take completely different sample-by-sample values.
            </p>
            <EquationBlock
              equation="Gaussian: x[n] ~ N(μ, σ²)     |     Uniform: u[n] ~ U(a, b)"
              pythonCode="rng = np.random.default_rng(seed); x = rng.normal(mu, sigma, N)"
              caption="Uniform theoretical mean = (a + b) / 2 and theoretical variance = (b − a)² / 12."
            />
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Why Do Independent Realizations Differ?
            </h2>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-400 list-disc list-inside leading-relaxed">
              <li>Each seed initializes a distinct pseudorandom trajectory through the distribution.</li>
              <li>Sample-level correlation between two independent realizations hovers near zero.</li>
              <li>Although individual waveforms look unrelated, their long-term averages converge toward identical theoretical statistics.</li>
              <li>Setting the same seed reproduces the exact same waveform for repeatable DSP testing and debugging.</li>
            </ul>
          </div>
        </div>
      )}

      {mode === 'application' && (
        <InsightCallout title="Engineering Application: Simulating Communication & Sensor Noise">
          <p>
            Before building hardware, DSP engineers test receivers, radar detectors, and biomedical monitors against synthetic noise models. <strong>Gaussian noise</strong> models thermal agitation in resistor networks, amplifiers, and RF front ends. <strong>Uniform noise</strong> models fixed-point ADC quantization error bounded tightly between ±Δ/2. Using controlled seeds guarantees repeatable regression tests across design iterations.
          </p>
        </InsightCallout>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
          <SliderControl
            id="gen-n"
            label="Number of Samples (N)"
            value={params.n}
            min={40}
            max={1000}
            step={20}
            unit="samples"
            onChange={(v) => setParams((p) => ({ ...p, n: v }))}
          />

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Gaussian N(μ, σ²)
            </div>
            <SliderControl
              id="gen-gmean"
              label="Mean (μ)"
              value={params.gaussMean}
              min={-3}
              max={3}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={(v) => setParams((p) => ({ ...p, gaussMean: v }))}
            />
            <SliderControl
              id="gen-gvar"
              label="Variance (σ²)"
              value={params.gaussVar}
              min={0.1}
              max={4.0}
              step={0.1}
              format={(v) => v.toFixed(2)}
              onChange={(v) => setParams((p) => ({ ...p, gaussVar: v }))}
              helper={`Std dev σ = ${data.gaussStd.toFixed(3)}`}
            />
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Uniform U(a, b)
            </div>
            <SliderControl
              id="gen-ulow"
              label="Lower Limit (a)"
              value={safeLow}
              min={-5}
              max={2}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={(v) =>
                setParams((p) => ({ ...p, uLow: Math.min(v, p.uHigh - 0.5) }))
              }
            />
            <SliderControl
              id="gen-uhigh"
              label="Upper Limit (b)"
              value={safeHigh}
              min={-2}
              max={5}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={(v) =>
                setParams((p) => ({ ...p, uHigh: Math.max(v, p.uLow + 0.5) }))
              }
              helper={`Theoretical μ=${data.uTheo.mean.toFixed(2)}, σ²=${data.uTheo.variance.toFixed(2)}`}
            />
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
            <SliderControl
              id="gen-seed1"
              label="Random Seed 1"
              value={params.seed1}
              min={1}
              max={999}
              step={1}
              onChange={(v) => setParams((p) => ({ ...p, seed1: v }))}
            />
            <SliderControl
              id="gen-seed2"
              label="Random Seed 2"
              value={params.seed2}
              min={1}
              max={999}
              step={1}
              onChange={(v) => setParams((p) => ({ ...p, seed2: v }))}
            />
          </div>
        </aside>

        <div className="xl:col-span-9 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="Gaussian Realization 1"
              value={data.g1Stats.mean.toFixed(3)}
              sublabel={`σ̂² = ${data.g1Stats.variance.toFixed(3)} (μ=${params.gaussMean.toFixed(2)})`}
              tone="accent"
            />
            <MetricTile
              label="Gaussian Realization 2"
              value={data.g2Stats.mean.toFixed(3)}
              sublabel={`σ̂² = ${data.g2Stats.variance.toFixed(3)} (seed ${params.seed2})`}
            />
            <MetricTile
              label="Uniform Mean μ̂"
              value={data.u1Stats.mean.toFixed(3)}
              sublabel={`Range [${safeLow.toFixed(1)}, ${safeHigh.toFixed(1)}] · Theo ${data.uTheo.mean.toFixed(2)}`}
              tone="positive"
            />
            <MetricTile
              label="Pairwise Correlation ρ₁₂"
              value={data.corrBetween.toFixed(3)}
              sublabel={Math.abs(data.corrBetween) < 0.25 ? 'Independent (~0)' : 'Chance overlap'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="1. Gaussian Random Signal vs. Sample Index"
              subtitle={`Seed ${params.seed1} · N(μ = ${params.gaussMean.toFixed(2)}, σ² = ${params.gaussVar.toFixed(2)})`}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={235}
              precision={3}
              testId="chart-gen-gauss"
              series={[
                {
                  id: 'g1',
                  label: 'Gaussian x₁[n]',
                  x: data.nAxis,
                  y: data.gauss1,
                  color: SIGNAL_COLORS.original,
                  strokeWidth: 1.45,
                },
                {
                  id: 'gmean',
                  label: 'Mean μ',
                  x: [0, Math.max(1, params.n - 1)],
                  y: [params.gaussMean, params.gaussMean],
                  color: SIGNAL_COLORS.noise,
                  dashed: true,
                  strokeWidth: 1.3,
                },
              ]}
            />

            <SignalChart
              title="2. Uniform Random Signal vs. Sample Index"
              subtitle={`Seed ${params.seed1} · Strictly bounded inside [${safeLow.toFixed(2)}, ${safeHigh.toFixed(2)}]`}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={235}
              precision={3}
              testId="chart-gen-unif"
              series={[
                {
                  id: 'u1',
                  label: 'Uniform u₁[n]',
                  x: data.nAxis,
                  y: data.unif1,
                  color: SIGNAL_COLORS.filtered,
                  strokeWidth: 1.45,
                },
                {
                  id: 'ubounds-hi',
                  label: 'Upper b',
                  x: [0, Math.max(1, params.n - 1)],
                  y: [safeHigh, safeHigh],
                  color: SIGNAL_COLORS.theory,
                  dashed: true,
                  strokeWidth: 1.1,
                },
                {
                  id: 'ubounds-lo',
                  label: 'Lower a',
                  x: [0, Math.max(1, params.n - 1)],
                  y: [safeLow, safeLow],
                  color: SIGNAL_COLORS.theory,
                  dashed: true,
                  strokeWidth: 1.1,
                },
              ]}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                3. Two Independent Realizations (Same Distribution, Different Seeds)
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800/80">
                {(['gaussian', 'uniform'] as const).map((dist) => (
                  <button
                    key={dist}
                    type="button"
                    onClick={() => setParams((p) => ({ ...p, compareDist: dist }))}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer capitalize ${
                      params.compareDist === dist
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {dist}
                  </button>
                ))}
              </div>
            </div>

            <SignalChart
              title={`Realization 1 (seed ${params.seed1}) vs. Realization 2 (seed ${params.seed2})`}
              subtitle={`Sample-to-sample correlation ρ₁₂ = ${data.corrBetween.toFixed(3)} · Unrelated waveforms from identical rules`}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={240}
              precision={3}
              testId="chart-gen-realizations"
              series={[
                {
                  id: 'r1',
                  label: `Seed ${params.seed1}`,
                  x: data.nAxis,
                  y: params.compareDist === 'gaussian' ? data.gauss1 : data.unif1,
                  color: SIGNAL_COLORS.original,
                  strokeWidth: 1.5,
                },
                {
                  id: 'r2',
                  label: `Seed ${params.seed2}`,
                  x: data.nAxis,
                  y: params.compareDist === 'gaussian' ? data.gauss2 : data.unif2,
                  color: SIGNAL_COLORS.noise,
                  strokeWidth: 1.4,
                  opacity: 0.85,
                },
              ]}
            />
          </div>

          {/* Amplitude Distributions of Both Realizations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title={`Realization 1 Amplitude Distribution (${params.compareDist})`}
              subtitle={`Seed ${params.seed1} · Mean ${(params.compareDist === 'gaussian' ? data.g1Stats.mean : data.u1Stats.mean).toFixed(3)}, Var ${(params.compareDist === 'gaussian' ? data.g1Stats.variance : data.u1Stats.variance).toFixed(3)}`}
              xLabel="Amplitude"
              yLabel="Density"
              height={200}
              precision={3}
              series={[
                {
                  id: 'h1',
                  label: `Seed ${params.seed1}`,
                  x: data.h1.centers,
                  y: data.h1.density,
                  color: SIGNAL_COLORS.original,
                  type: 'bar',
                  barWidth: data.h1.binWidth * 0.88,
                  opacity: 0.72,
                },
              ]}
            />
            <SignalChart
              title={`Realization 2 Amplitude Distribution (${params.compareDist})`}
              subtitle={`Seed ${params.seed2} · Mean ${(params.compareDist === 'gaussian' ? data.g2Stats.mean : data.u2Stats.mean).toFixed(3)}, Var ${(params.compareDist === 'gaussian' ? data.g2Stats.variance : data.u2Stats.variance).toFixed(3)}`}
              xLabel="Amplitude"
              yLabel="Density"
              height={200}
              precision={3}
              series={[
                {
                  id: 'h2',
                  label: `Seed ${params.seed2}`,
                  x: data.h2.centers,
                  y: data.h2.density,
                  color: SIGNAL_COLORS.noise,
                  type: 'bar',
                  barWidth: data.h2.binWidth * 0.88,
                  opacity: 0.72,
                },
              ]}
            />
          </div>

          {/* Add Artificial Gaussian Noise to Uploaded Audio */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  4. Add Artificial Gaussian Noise to Active Audio: y[n] = s[n] + w[n]
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Recording: {recording.name} · Current SNR = {mixedAudio.snrDb.toFixed(2)} dB
                </p>
              </div>
              <div className="w-full sm:w-64">
                <SliderControl
                  id="exp1-audio-noise"
                  label="Noise RMS"
                  value={noiseConfig.intensity}
                  min={0}
                  max={0.3}
                  step={0.005}
                  format={(v) => v.toFixed(3)}
                  onChange={(v) => updateNoiseConfig({ type: 'gaussian', intensity: v, seed: params.seed1 })}
                />
              </div>
            </div>

            <SignalChart
              title="Audio Waveform Before & After Adding Gaussian Noise (First 400 Samples)"
              subtitle={`y[n] = s[n] + w[n] (seed ${noiseConfig.seed})`}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={200}
              precision={4}
              series={[
                { id: 'ao', label: 'Original s[n]', x: audioPreviewX, y: audioPreviewOrig, color: SIGNAL_COLORS.original, strokeWidth: 1.5 },
                { id: 'an', label: 'Noisy y[n]', x: audioPreviewX, y: audioPreviewNoisy, color: SIGNAL_COLORS.received, strokeWidth: 1.25, opacity: 0.78 },
              ]}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <AudioPlayerCard track="original" samples={activeSamples} compact />
              <AudioPlayerCard track="noisy" samples={mixedAudio.noisy} compact />
            </div>
          </div>

          <TeachingSection
            testing="Why two independent realizations from the exact same Gaussian or Uniform distribution produce different sample-by-sample waveforms, and how synthetic Gaussian noise corrupts real audio."
            concept="Random Processes, Independent Realizations, Seeds & Additive Noise Model"
            equation="x[n] ~ N(μ, σ²)  |  u[n] ~ U(a, b)  |  y[n] = s[n] + w[n]"
            graphRepresents="Time waveforms and normalized amplitude histograms for two independent draws, plus a real audio segment with additive Gaussian noise."
            expectedObservation="Gaussian samples show unbounded bell-shaped tails while Uniform samples stay clipped inside [a, b]. Pairwise correlation ρ₁₂ hovers near 0."
            actualInterpretation={`With N = ${params.n}, Realization 1 and 2 have pairwise correlation ρ₁₂ = ${data.corrBetween.toFixed(3)}. Injecting Gaussian noise at RMS ${noiseConfig.intensity.toFixed(3)} gives an audio SNR of ${mixedAudio.snrDb.toFixed(2)} dB.`}
            application="Repeatable simulation of thermal amplifier noise and ADC quantization error before deploying real-time DSP audio hardware."
          />

          <ColabCodePanel title="Investigation 1: Random-Signal Generation" code={colabCode} />
        </div>
      </div>
    </section>
  );
};
