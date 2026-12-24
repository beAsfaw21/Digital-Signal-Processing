import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { generateGaussianWhite, generateUniformWhite } from '../dsp/prng';
import {
  applyFilter,
  applyZeroPhaseFilter,
  autocorrelation,
  computeHistogram,
  computeSNRdb,
  computeStats,
  designButterworthLPF,
  designMovingAverage,
  designWindowedSincLPF,
  gaussianPDF,
  uniformPDF,
  welchPSD,
} from '../dsp/math';
import { buildColabInv5 } from '../dsp/colabSnippets';
import { SignalChart } from '../components/SignalChart';
import { SIGNAL_COLORS } from '../components/signalColors';
import {
  ColabCodePanel,
  EquationBlock,
  InsightCallout,
  MetricTile,
  ModeSwitcher,
  SliderControl,
  type LearningMode,
} from '../components/LabUI';

type FilterType = 'sinc' | 'butterworth' | 'moving-average';
type NoiseDist = 'gaussian' | 'uniform';

const DEFAULT_INV5 = {
  freqHz: 45,
  amplitude: 1.0,
  fs: 1000,
  noiseDist: 'gaussian' as NoiseDist,
  noiseVariance: 0.6,
  length: 512,
  filterType: 'sinc' as FilterType,
  cutoffHz: 110,
  order: 24,
  zeroPhase: true,
  seed: 73,
};

export const NoiseRemovalLab: React.FC = () => {
  const [mode, setMode] = useState<LearningMode>('experiment');
  const [params, setParams] = useState(DEFAULT_INV5);

  const handleReset = () => setParams(DEFAULT_INV5);
  const handleNewRealization = () =>
    setParams((p) => ({ ...p, seed: ((p.seed * 1664525 + 1013904223) % 9999) + 1 }));

  const safeCutoff = Math.min(params.cutoffHz, Math.floor(params.fs * 0.45));

  const data = useMemo(() => {
    const {
      freqHz,
      amplitude,
      fs,
      noiseDist,
      noiseVariance,
      length,
      filterType,
      order,
      zeroPhase,
      seed,
    } = params;
    const fc = Math.max(Math.round(fs * 0.02), safeCutoff);

    // Stage 1: Transmitted signal s[n]
    const nAxis = Array.from({ length }, (_, i) => i);
    const clean = nAxis.map((n) => amplitude * Math.sin((2 * Math.PI * freqHz * n) / fs));

    // Stage 2 & 3: Additive noise w[n] and received signal r[n] = s[n] + w[n]
    const noise =
      noiseDist === 'uniform'
        ? generateUniformWhite(length, noiseVariance, seed, 0)
        : generateGaussianWhite(length, noiseVariance, seed, 0);
    const received = clean.map((s, i) => s + noise[i]);

    // Stage 4, 5, 6, 7: Noise statistical & spectral analysis
    const noiseStats = computeStats(noise);
    const noiseHist = computeHistogram(noise, 24);
    const pdfX: number[] = [];
    const pdfY: number[] = [];
    const x0 = noiseHist.centers[0] - noiseHist.binWidth;
    const x1 = noiseHist.centers[noiseHist.centers.length - 1] + noiseHist.binWidth;
    for (let i = 0; i <= 80; i++) {
      const xv = x0 + (i / 80) * (x1 - x0);
      pdfX.push(xv);
      pdfY.push(
        noiseDist === 'uniform'
          ? uniformPDF(xv, 0, noiseVariance)
          : gaussianPDF(xv, 0, noiseVariance)
      );
    }
    const noiseRxx = autocorrelation(noise, 20, 'normalized');
    const noisePsd = welchPSD(noise, fs, Math.min(128, length), 0.5);

    // Stage 8 & 9: Digital filtering & recovery
    const coeffs =
      filterType === 'moving-average'
        ? designMovingAverage(Math.max(2, Math.round(order / 3)))
        : filterType === 'butterworth'
          ? designButterworthLPF(fc, fs)
          : designWindowedSincLPF(order, fc, fs);

    const recovered = zeroPhase
      ? applyZeroPhaseFilter(received, coeffs)
      : applyFilter(received, coeffs);

    // Stage 10: PSD before and after filtering
    const psdReceived = welchPSD(received, fs, Math.min(128, length), 0.5);
    const psdRecovered = welchPSD(recovered, fs, Math.min(128, length), 0.5);

    // Stage 11 & 12: Consistent SNR definition before & after filtering
    const residual = recovered.map((v, i) => v - clean[i]);
    const pSignal = computeStats(clean).power;
    const pNoiseIn = noiseStats.power;
    const pErrorOut = computeStats(residual).power;
    const snrBefore = computeSNRdb(clean, noise);
    const snrAfter = computeSNRdb(clean, residual);
    const snrGain = snrAfter - snrBefore;

    const viewLen = Math.min(180, length);
    const isDistorting = filterType !== 'moving-average' && fc < freqHz * 1.1;

    return {
      nAxisView: nAxis.slice(0, viewLen),
      cleanView: clean.slice(0, viewLen),
      noiseView: noise.slice(0, viewLen),
      receivedView: received.slice(0, viewLen),
      recoveredView: recovered.slice(0, viewLen),
      noiseStats,
      noiseHist,
      pdfX,
      pdfY,
      noiseRxx,
      noisePsd,
      psdReceived,
      psdRecovered,
      coeffs,
      pSignal,
      pNoiseIn,
      pErrorOut,
      snrBefore,
      snrAfter,
      snrGain,
      fc,
      isDistorting,
    };
  }, [params, safeCutoff]);

  const colabCode = useMemo(
    () =>
      buildColabInv5({
        fs: params.fs,
        n: params.length,
        freqHz: params.freqHz,
        amplitude: params.amplitude,
        dist: params.noiseDist,
        noiseVar: params.noiseVariance,
        filterType: params.filterType,
        cutoffHz: data.fc,
        order: params.order,
        seed: params.seed,
      }),
    [params, data.fc]
  );

  return (
    <section className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Investigation 5 · Group 9 Independent Practical Investigation
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Communication Noise Analysis System
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl text-balance">
            Complete 12-stage simulation characterizing channel noise in time, probability, lag, and frequency domains before recovering the transmitted signal via digital filtering.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          <span>s[n] Tx</span>
          <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span>+w[n]</span>
          <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span>r[n] Rx</span>
          <ArrowRight className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Filter</span>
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
            Consistent SNR Definition & 12-Stage Pipeline
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-4xl">
            To evaluate a denoising filter fairly, both input and output SNR must use the exact same clean signal power <span className="font-mono">P_s = E&#123;s²[n]&#125;</span> in the numerator. At the input, noise power is <span className="font-mono">E&#123;w²[n]&#125;</span>. At the output, residual error power <span className="font-mono">E&#123;(ŷ[n] − s[n])²&#125;</span> captures both leftover passband noise <em>and</em> any signal attenuation caused by choosing too low a cutoff frequency.
          </p>
          <EquationBlock
            equation="SNR_in = 10 log₁₀( P_s / E{w²} )    |    SNR_out = 10 log₁₀( P_s / E{(ŷ − s)²} )    |    ΔSNR = SNR_out − SNR_in"
            pythonCode="snr_out = 10 * np.log10(np.mean(s**2) / np.mean((y - s)**2))"
          />
        </div>
      )}

      {mode === 'application' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <InsightCallout title="Limitations of Linear Low-Pass Filtering">
            <p>
              <strong>1. In-band noise remains:</strong> Any noise frequency inside the filter passband overlaps the message spectrum and cannot be removed by a static low-pass filter.
            </p>
            <p>
              <strong>2. Stationary model & edge transients:</strong> Real wireless channels experience fading, bursty impulse noise, and phase drift, while finite-length filtering introduces boundary distortion near the start and end of short captures.
            </p>
          </InsightCallout>
          <InsightCallout title="Possible Improvements for Future Work">
            <p>
              <strong>Optimal Wiener / Matched Filtering:</strong> When the exact signal frequency or pulse shape is known, a narrowband bandpass filter or matched filter removes dramatically more noise than a general low-pass filter.
            </p>
            <p>
              <strong>Adaptive Cancellation (LMS / RLS):</strong> Tracking non-stationary interference dynamically with a reference noise channel outperforms fixed-coefficient filters.
            </p>
          </InsightCallout>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Control Panel */}
        <aside className="xl:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Transmitted Signal s[n]
            </div>
            <SliderControl
              id="i5-freq"
              label="Signal Frequency (f₀)"
              value={params.freqHz}
              min={15}
              max={Math.min(250, Math.floor(params.fs * 0.4))}
              step={5}
              unit="Hz"
              onChange={(v) => setParams((p) => ({ ...p, freqHz: v }))}
            />
            <SliderControl
              id="i5-amp"
              label="Signal Amplitude (A)"
              value={params.amplitude}
              min={0.25}
              max={2.5}
              step={0.25}
              format={(v) => v.toFixed(2)}
              onChange={(v) => setParams((p) => ({ ...p, amplitude: v }))}
            />
            <SliderControl
              id="i5-fs"
              label="Sampling Freq (fs)"
              value={params.fs}
              min={400}
              max={2000}
              step={200}
              unit="Hz"
              onChange={(v) => setParams((p) => ({ ...p, fs: v }))}
            />
            <SliderControl
              id="i5-len"
              label="Number of Samples (N)"
              value={params.length}
              min={128}
              max={2048}
              step={128}
              unit="samples"
              onChange={(v) => setParams((p) => ({ ...p, length: v }))}
            />
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Channel Noise w[n]
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['gaussian', 'uniform'] as const).map((dist) => (
                <button
                  key={dist}
                  type="button"
                  onClick={() => setParams((p) => ({ ...p, noiseDist: dist }))}
                  className={`py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer capitalize ${
                    params.noiseDist === dist
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {dist}
                </button>
              ))}
            </div>
            <SliderControl
              id="i5-nvar"
              label="Noise Variance (σ_w²)"
              value={params.noiseVariance}
              min={0.05}
              max={3.0}
              step={0.05}
              format={(v) => v.toFixed(2)}
              onChange={(v) => setParams((p) => ({ ...p, noiseVariance: v }))}
            />
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Digital Filter
            </div>
            <select
              aria-label="Receiver filter type"
              value={params.filterType}
              onChange={(e) =>
                setParams((p) => ({ ...p, filterType: e.target.value as FilterType }))
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="sinc">FIR Windowed-Sinc LPF</option>
              <option value="butterworth">Butterworth IIR LPF</option>
              <option value="moving-average">Moving Average FIR</option>
            </select>

            {params.filterType !== 'moving-average' && (
              <SliderControl
                id="i5-fc"
                label="Cutoff Frequency (fc)"
                value={data.fc}
                min={Math.round(params.fs * 0.02)}
                max={Math.round(params.fs * 0.45)}
                step={5}
                unit="Hz"
                onChange={(v) => setParams((p) => ({ ...p, cutoffHz: v }))}
                helper={
                  data.isDistorting
                    ? 'Warning: fc cuts below/near signal f₀.'
                    : `Signal tone is at ${params.freqHz} Hz.`
                }
              />
            )}

            {params.filterType !== 'butterworth' && (
              <SliderControl
                id="i5-order"
                label="Filter Order (M)"
                value={params.order}
                min={6}
                max={48}
                step={2}
                unit="taps"
                onChange={(v) => setParams((p) => ({ ...p, order: v }))}
              />
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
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

        {/* All 12 Stages */}
        <div className="xl:col-span-9 space-y-4">
          {/* SNR & Noise Stats Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricTile
              label="SNR Before Filtering"
              value={data.snrBefore.toFixed(2)}
              unit="dB"
              sublabel={`Ps=${data.pSignal.toFixed(3)} / Pw=${data.pNoiseIn.toFixed(3)}`}
            />
            <MetricTile
              label="SNR After Filtering"
              value={data.snrAfter.toFixed(2)}
              unit="dB"
              sublabel={`Residual P=${data.pErrorOut.toFixed(4)} V²`}
              tone={data.snrAfter > data.snrBefore ? 'positive' : 'warning'}
            />
            <MetricTile
              label="SNR Improvement (ΔSNR)"
              value={`${data.snrGain >= 0 ? '+' : ''}${data.snrGain.toFixed(2)}`}
              unit="dB"
              sublabel={data.snrGain >= 0 ? 'Signal improved' : 'Distortion dominated'}
              tone={data.snrGain >= 0 ? 'accent' : 'warning'}
            />
            <MetricTile
              label={`Noise Mean / Var (${params.noiseDist})`}
              value={data.noiseStats.mean.toFixed(3)}
              sublabel={`Unbiased s² = ${data.noiseStats.variance.toFixed(3)} (target ${params.noiseVariance.toFixed(2)})`}
            />
          </div>

          {/* Stages 1–3: Time-Domain Channel Signals */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="Stages 1–2. Transmitted s[n] & Noise w[n]"
              subtitle={`f₀ = ${params.freqHz} Hz, A = ${params.amplitude.toFixed(2)}, ${params.noiseDist} noise`}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={210}
              precision={3}
              testId="chart-i5-tx"
              series={[
                {
                  id: 'i5-w',
                  label: 'Noise w[n]',
                  x: data.nAxisView,
                  y: data.noiseView,
                  color: SIGNAL_COLORS.noise,
                  strokeWidth: 1.0,
                  opacity: 0.55,
                },
                {
                  id: 'i5-s',
                  label: 'Tx s[n]',
                  x: data.nAxisView,
                  y: data.cleanView,
                  color: SIGNAL_COLORS.original,
                  strokeWidth: 1.9,
                },
              ]}
            />

            <SignalChart
              title="Stage 3. Received Noisy Signal r[n] = s[n] + w[n]"
              subtitle="Input entering the receiver digital filter"
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={210}
              precision={3}
              testId="chart-i5-rx"
              series={[
                {
                  id: 'i5-r',
                  label: 'Received r[n]',
                  x: data.nAxisView,
                  y: data.receivedView,
                  color: SIGNAL_COLORS.received,
                  strokeWidth: 1.4,
                },
              ]}
            />
          </div>

          {/* Stages 4–7: Noise Characterization */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SignalChart
              title="Stage 5. Noise Histogram"
              subtitle={`Empirical vs. ${params.noiseDist} PDF`}
              xLabel="Noise value"
              yLabel="Density"
              height={195}
              precision={2}
              testId="chart-i5-hist"
              series={[
                {
                  id: 'nh',
                  label: 'Histogram',
                  x: data.noiseHist.centers,
                  y: data.noiseHist.density,
                  color: SIGNAL_COLORS.histogram,
                  type: 'bar',
                  barWidth: data.noiseHist.binWidth * 0.88,
                  opacity: 0.65,
                },
                {
                  id: 'np',
                  label: 'PDF',
                  x: data.pdfX,
                  y: data.pdfY,
                  color: SIGNAL_COLORS.pdfCurve,
                  strokeWidth: 1.6,
                },
              ]}
            />

            <SignalChart
              title="Stage 6. Noise Autocorrelation"
              subtitle="Normalized Rww[k] ≈ δ[k]"
              xLabel="Lag k"
              yLabel="ρww[k]"
              height={195}
              precision={2}
              testId="chart-i5-rxx"
              series={[
                {
                  id: 'nr',
                  label: 'ρww[k]',
                  x: data.noiseRxx.lags,
                  y: data.noiseRxx.values,
                  color: SIGNAL_COLORS.correlation,
                  type: 'stem',
                },
              ]}
            />

            <SignalChart
              title="Stage 7. Noise PSD (Welch)"
              subtitle="Flat broadband spectrum"
              xLabel="Freq (Hz)"
              yLabel="PSD (V²/Hz)"
              height={195}
              precision={4}
              testId="chart-i5-npsd"
              series={[
                {
                  id: 'npd',
                  label: 'Noise PSD',
                  x: data.noisePsd.frequencies,
                  y: data.noisePsd.psd,
                  color: SIGNAL_COLORS.noise,
                  type: 'area',
                  strokeWidth: 1.6,
                },
              ]}
            />
          </div>

          {/* Stages 8–10: Recovery & PSD Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="Stages 8–9. Filtered Output ŷ[n] vs. Clean s[n]"
              subtitle={data.coeffs.label}
              xLabel="Sample index n"
              yLabel="Amplitude"
              height={235}
              precision={3}
              testId="chart-i5-rec"
              series={[
                {
                  id: 'rec-s',
                  label: 'Clean s[n]',
                  x: data.nAxisView,
                  y: data.cleanView,
                  color: SIGNAL_COLORS.original,
                  dashed: true,
                  strokeWidth: 1.6,
                },
                {
                  id: 'rec-y',
                  label: 'Filtered ŷ[n]',
                  x: data.nAxisView,
                  y: data.recoveredView,
                  color: SIGNAL_COLORS.filtered,
                  strokeWidth: 2,
                },
              ]}
            />

            <SignalChart
              title="Stage 10. PSD Before & After Filtering"
              subtitle="High-frequency noise drops while tone peak stays intact"
              xLabel="Frequency (Hz)"
              yLabel="PSD (dB/Hz)"
              height={235}
              precision={1}
              yDomain={[-60, 5]}
              showZeroLine={false}
              testId="chart-i5-psd-cmp"
              series={[
                {
                  id: 'p-rx',
                  label: 'Before (r[n])',
                  x: data.psdReceived.frequencies,
                  y: data.psdReceived.psdDb.map((v) => Math.max(-60, v)),
                  color: SIGNAL_COLORS.received,
                  strokeWidth: 1.5,
                },
                {
                  id: 'p-out',
                  label: 'After (ŷ[n])',
                  x: data.psdRecovered.frequencies,
                  y: data.psdRecovered.psdDb.map((v) => Math.max(-60, v)),
                  color: SIGNAL_COLORS.filtered,
                  strokeWidth: 2,
                },
              ]}
              markers={[
                { x: params.freqHz, label: `f₀=${params.freqHz}`, color: SIGNAL_COLORS.original, dashed: true },
                ...(params.filterType !== 'moving-average'
                  ? [{ x: data.fc, label: `fc=${data.fc}`, color: SIGNAL_COLORS.noise, dashed: true }]
                  : []),
              ]}
            />
          </div>

          {/* Engineering Assessment, Limitations & Improvements */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InsightCallout title="Does Filtering Improve the Signal?">
              <p>
                {data.isDistorting
                  ? `Poor filter selection detected: cutoff (${data.fc} Hz) attenuates the useful ${params.freqHz} Hz tone itself! Even though high-frequency noise disappears, residual error rises and net SNR gain is ${data.snrGain >= 0 ? '+' : ''}${data.snrGain.toFixed(2)} dB.`
                  : `Yes. ${data.coeffs.label} preserves the ${params.freqHz} Hz message while cutting out-of-band noise for a net gain of ${data.snrGain >= 0 ? '+' : ''}${data.snrGain.toFixed(2)} dB (${data.snrBefore.toFixed(2)} dB → ${data.snrAfter.toFixed(2)} dB).`}
              </p>
            </InsightCallout>
            <InsightCallout title="Limitations & Possible Improvement">
              <p>
                <strong>Limitation:</strong> A static low-pass filter leaves all passband noise (0 to {data.fc} Hz) untouched and assumes stationary noise.
                {' '}<strong>Improvement:</strong> Replacing the LPF with a narrowband bandpass filter centered on {params.freqHz} Hz, a matched filter, or an adaptive LMS noise canceler further increases SNR.
              </p>
            </InsightCallout>
          </div>

          <ColabCodePanel title="Investigation 5: 12-Stage Noise Analysis" code={colabCode} />
        </div>
      </div>
    </section>
  );
};
