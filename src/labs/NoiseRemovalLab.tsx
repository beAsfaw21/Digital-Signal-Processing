import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { generateGaussianWhite } from '../dsp/prng';
import {
  applyFilter,
  applyZeroPhaseFilter,
  computeSNRdb,
  computeStats,
  designButterworthLPF,
  designMovingAverage,
  designWindowedSincLPF,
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

type FilterType = 'sinc' | 'butterworth' | 'moving-average';
type SignalPreset = 'sine' | 'dual-tone' | 'pulse';

const DEFAULT_COMM = {
  preset: 'dual-tone' as SignalPreset,
  noiseVariance: 0.55,
  filterType: 'sinc' as FilterType,
  cutoffHz: 110,
  order: 24,
  zeroPhase: true,
  fs: 1000,
  length: 512,
  seed: 73,
};

export const NoiseRemovalLab: React.FC = () => {
  const [mode, setMode] = useState<LearningMode>('experiment');
  const [params, setParams] = useState(DEFAULT_COMM);

  const handleReset = () => setParams(DEFAULT_COMM);
  const handleNewRealization = () =>
    setParams((p) => ({ ...p, seed: ((p.seed * 1664525 + 1013904223) % 9999) + 1 }));

  const data = useMemo(() => {
    const { preset, noiseVariance, filterType, cutoffHz, order, zeroPhase, fs, length, seed } =
      params;

    const nAxis = Array.from({ length }, (_, i) => i);
    const clean = nAxis.map((n) => {
      const t = n / fs;
      if (preset === 'sine') {
        return Math.sin(2 * Math.PI * 35 * t);
      }
      if (preset === 'pulse') {
        // Smooth raised-cosine baseband pulse sequence
        const mod = n % 128;
        if (mod < 40) return 0.9 * Math.sin((Math.PI * mod) / 40);
        if (mod >= 64 && mod < 104) return -0.9 * Math.sin((Math.PI * (mod - 64)) / 40);
        return 0;
      }
      // Dual-tone message (25 Hz + 65 Hz)
      return 0.75 * Math.sin(2 * Math.PI * 25 * t) + 0.55 * Math.sin(2 * Math.PI * 65 * t);
    });

    const noise = generateGaussianWhite(length, noiseVariance, seed);
    const received = clean.map((s, i) => s + noise[i]);

    const coeffs =
      filterType === 'moving-average'
        ? designMovingAverage(Math.max(2, Math.round(order / 3)))
        : filterType === 'butterworth'
          ? designButterworthLPF(cutoffHz, fs)
          : designWindowedSincLPF(order, cutoffHz, fs);

    const recovered = zeroPhase
      ? applyZeroPhaseFilter(received, coeffs)
      : applyFilter(received, coeffs);

    const residual = recovered.map((v, i) => v - clean[i]);
    const snrBefore = computeSNRdb(clean, noise);
    const snrAfter = computeSNRdb(clean, residual);
    const snrGain = snrAfter - snrBefore;

    const psdReceived = welchPSD(received, fs, 128);
    const psdRecovered = welchPSD(recovered, fs, 128);
    const psdClean = welchPSD(clean, fs, 128);

    const viewLen = Math.min(200, length);
    const pClean = computeStats(clean).power;
    const pResidual = computeStats(residual).power;

    // Detect if cutoff is heavily distorting useful signal energy
    const isDistorting =
      (filterType !== 'moving-average' && preset === 'dual-tone' && cutoffHz < 72) ||
      (filterType !== 'moving-average' && preset === 'sine' && cutoffHz < 42);

    return {
      nAxis: nAxis.slice(0, viewLen),
      cleanView: clean.slice(0, viewLen),
      noiseView: noise.slice(0, viewLen),
      receivedView: received.slice(0, viewLen),
      recoveredView: recovered.slice(0, viewLen),
      snrBefore,
      snrAfter,
      snrGain,
      psdReceived,
      psdRecovered,
      psdClean,
      coeffs,
      pClean,
      pResidual,
      isDistorting,
    };
  }, [params]);

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Practical Application · Receiver Denoising
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Communication Noise Removal
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Simulate an end-to-end communication channel, apply digital low-pass filters, and quantify the SNR trade-off between noise suppression and signal distortion.
          </p>
        </div>

        {/* Clean Signal Pipeline Ribbon */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          <span>s[n] Tx</span>
          <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span>Channel (+w[n])</span>
          <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span>r[n] Rx</span>
          <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Digital Filter</span>
          <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span>ŷ[n]</span>
        </div>
      </div>

      <ModeSwitcher
        mode={mode}
        onChange={setMode}
        onReset={handleReset}
        onNewRealization={handleNewRealization}
      />

      {mode === 'learn' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Signal-to-Noise Ratio & Channel Recovery
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-4xl">
            When a transmitted message <span className="font-mono">s[n]</span> travels through a noisy channel, the receiver observes <span className="font-mono">r[n] = s[n] + w[n]</span>. Because the useful message usually occupies a limited low-frequency band while white noise spans the entire Nyquist range, a low-pass filter removes out-of-band noise and boosts SNR.
          </p>
          <EquationBlock
            equation="r[n] = s[n] + w[n]     |     SNR(dB) = 10 · log₁₀( P_signal / P_noise )"
            pythonCode="snr_out = 10 * np.log10(np.mean(s**2) / np.mean((y_hat - s)**2))"
            caption="After filtering, we measure the total residual error e[n] = ŷ[n] − s[n], which captures both leftover noise and any distortion introduced by the filter."
          />
        </div>
      )}

      {mode === 'application' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <InsightCallout title="The Fundamental Engineering Trade-Off">
            <p>
              Lowering the filter cutoff removes more broadband noise—raising SNR initially. However, once <span className="font-mono">fc</span> drops below the message’s highest frequency component (try <span className="font-mono">fc &lt; 65 Hz</span> on the Dual-Tone message), the filter attenuates the <em>useful signal itself</em>, causing the residual error <span className="font-mono">ŷ[n] − s[n]</span> to spike and SNR to collapse.
            </p>
          </InsightCallout>
          <InsightCallout title="Causal vs. Zero-Phase Filtering">
            <p>
              Real-time receivers must use <strong>causal filters</strong>, which introduce a group delay shifting the waveform rightward (notice the alignment difference in SNR!). Offline processing (audio mastering, biomedical ECG analysis) uses <strong>zero-phase forward-backward filtering</strong> (<span className="font-mono">filtfilt</span>) to keep waveform timing intact.
            </p>
          </InsightCallout>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
              Transmitted Message s[n]
            </label>
            <select
              value={params.preset}
              aria-label="Transmitted message preset"
              onChange={(e) => setParams((p) => ({ ...p, preset: e.target.value as SignalPreset }))}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="dual-tone">Dual-Tone (25 Hz + 65 Hz)</option>
              <option value="sine">Single Tone (35 Hz)</option>
              <option value="pulse">Baseband Data Pulses</option>
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
              Receiver Filter
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {[
                { id: 'sinc', label: 'FIR Windowed-Sinc LPF', sub: 'Sharp linear-phase cutoff' },
                { id: 'butterworth', label: 'Butterworth IIR LPF', sub: 'Smooth 2nd-order roll-off' },
                { id: 'moving-average', label: 'Moving Average FIR', sub: 'Simple boxcar smoother' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setParams((p) => ({ ...p, filterType: opt.id as FilterType }))}
                  className={`text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer ${
                    params.filterType === opt.id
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
              id="nr-noise"
              label="Noise Variance (σ_w²)"
              value={params.noiseVariance}
              min={0.05}
              max={2.5}
              step={0.05}
              format={(v) => v.toFixed(2)}
              onChange={(v) => setParams((p) => ({ ...p, noiseVariance: v }))}
            />

            {params.filterType !== 'moving-average' && (
              <SliderControl
                id="nr-fc"
                label="Cutoff Frequency (fc)"
                value={params.cutoffHz}
                min={20}
                max={400}
                step={5}
                unit="Hz"
                onChange={(v) => setParams((p) => ({ ...p, cutoffHz: v }))}
                helper={
                  data.isDistorting
                    ? 'Warning: cutoff is clipping the transmitted signal band.'
                    : 'Choose slightly above highest signal frequency.'
                }
              />
            )}

            {params.filterType !== 'butterworth' && (
              <SliderControl
                id="nr-order"
                label={params.filterType === 'moving-average' ? 'Smoothing Strength' : 'FIR Order (M)'}
                value={params.order}
                min={6}
                max={48}
                step={2}
                unit={params.filterType === 'moving-average' ? 'scale' : 'taps'}
                onChange={(v) => setParams((p) => ({ ...p, order: v }))}
              />
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={params.zeroPhase}
                onChange={(e) => setParams((p) => ({ ...p, zeroPhase: e.target.checked }))}
                className="rounded border-slate-300 dark:border-slate-600 text-sky-600"
              />
              Zero-phase filtering (filtfilt)
            </label>
          </div>
        </aside>

        {/* Graphs & Metrics */}
        <div className="xl:col-span-9 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="SNR Before Filtering"
              value={data.snrBefore.toFixed(2)}
              unit="dB"
              sublabel="10·log₁₀(Ps/Pw)"
            />
            <MetricTile
              label="SNR After Filtering"
              value={data.snrAfter.toFixed(2)}
              unit="dB"
              sublabel={data.coeffs.label}
              tone={data.snrAfter > data.snrBefore ? 'positive' : 'warning'}
            />
            <MetricTile
              label="Net SNR Gain"
              value={`${data.snrGain >= 0 ? '+' : ''}${data.snrGain.toFixed(2)}`}
              unit="dB"
              sublabel={data.snrGain >= 0 ? 'Noise suppressed' : 'Distortion dominated'}
              tone={data.snrGain >= 0 ? 'accent' : 'warning'}
            />
            <MetricTile
              label="Residual Error Power"
              value={data.pResidual.toFixed(4)}
              unit="V²"
              sublabel={`vs Tx power ${data.pClean.toFixed(3)} V²`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="1. Original Transmitted s[n] & Noise w[n]"
              subtitle="Clean message compared against additive channel noise"
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={220}
              precision={3}
              testId="chart-nr-tx-noise"
              series={[
                {
                  id: 'noise',
                  label: 'Noise w[n]',
                  x: data.nAxis,
                  y: data.noiseView,
                  color: SIGNAL_COLORS.noise,
                  strokeWidth: 1.0,
                  opacity: 0.55,
                },
                {
                  id: 'clean',
                  label: 'Tx s[n]',
                  x: data.nAxis,
                  y: data.cleanView,
                  color: SIGNAL_COLORS.original,
                  strokeWidth: 2,
                },
              ]}
            />

            <SignalChart
              title="2. Received Noisy Signal r[n] = s[n] + w[n]"
              subtitle="What arrives at the receiver front end before filtering"
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={220}
              precision={3}
              testId="chart-nr-rx"
              series={[
                {
                  id: 'rx',
                  label: 'Received r[n]',
                  x: data.nAxis,
                  y: data.receivedView,
                  color: SIGNAL_COLORS.received,
                  strokeWidth: 1.4,
                },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="3. Filtered Output ŷ[n] vs. Original s[n]"
              subtitle={
                params.zeroPhase
                  ? 'Zero-phase aligned recovery overlaid on transmitted signal'
                  : 'Causal output showing group delay phase shift'
              }
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={245}
              precision={3}
              testId="chart-nr-recovered"
              series={[
                {
                  id: 'orig-ref',
                  label: 'Original s[n]',
                  x: data.nAxis,
                  y: data.cleanView,
                  color: SIGNAL_COLORS.original,
                  dashed: true,
                  strokeWidth: 1.6,
                },
                {
                  id: 'filtered',
                  label: 'Recovered ŷ[n]',
                  x: data.nAxis,
                  y: data.recoveredView,
                  color: SIGNAL_COLORS.filtered,
                  strokeWidth: 2,
                },
              ]}
            />

            <SignalChart
              title="4. PSD Before & After Filtering"
              subtitle="Message peaks stay preserved while out-of-band noise drops"
              xLabel="Frequency (Hz)"
              yLabel="PSD (dB/Hz)"
              height={245}
              precision={2}
              xUnit="Hz"
              yUnit="dB/Hz"
              yDomain={[-60, 0]}
              showZeroLine={false}
              testId="chart-nr-psd"
              series={[
                {
                  id: 'psd-rx',
                  label: 'Received r[n]',
                  x: data.psdReceived.frequencies,
                  y: data.psdReceived.psdDb.map((v) => Math.max(-60, v)),
                  color: SIGNAL_COLORS.received,
                  strokeWidth: 1.5,
                  opacity: 0.85,
                },
                {
                  id: 'psd-out',
                  label: 'Filtered ŷ[n]',
                  x: data.psdRecovered.frequencies,
                  y: data.psdRecovered.psdDb.map((v) => Math.max(-60, v)),
                  color: SIGNAL_COLORS.filtered,
                  strokeWidth: 2,
                },
                {
                  id: 'psd-s',
                  label: 'Clean s[n]',
                  x: data.psdClean.frequencies,
                  y: data.psdClean.psdDb.map((v) => Math.max(-60, v)),
                  color: SIGNAL_COLORS.original,
                  dashed: true,
                  strokeWidth: 1.3,
                  opacity: 0.8,
                },
              ]}
              markers={
                params.filterType !== 'moving-average'
                  ? [
                      {
                        x: params.cutoffHz,
                        label: `fc=${params.cutoffHz}`,
                        color: SIGNAL_COLORS.noise,
                        dashed: true,
                      },
                    ]
                  : []
              }
            />
          </div>

          <InsightCallout title="Noise Reduction vs. Signal Preservation">
            <p>
              {data.isDistorting
                ? `Your cutoff (${params.cutoffHz} Hz) is cutting into the transmitted signal bandwidth. Although the waveform looks smooth, important message energy is lost—raising residual error and lowering SNR.`
                : `With ${data.coeffs.label}, out-of-band noise above the message spectrum is suppressed for a net gain of ${data.snrGain >= 0 ? '+' : ''}${data.snrGain.toFixed(2)} dB. Notice on the PSD plot that noise inside the message passband cannot be separated by a linear frequency filter alone.`}
            </p>
          </InsightCallout>
        </div>
      </div>
    </section>
  );
};
