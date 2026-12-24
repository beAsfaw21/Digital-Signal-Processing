import React, { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  generateAR1,
  generateGaussianWhite,
  generateUniformWhite,
} from '../dsp/prng';
import {
  applyZeroPhaseFilter,
  autocorrelation,
  computeHistogram,
  computeSNRdb,
  computeStats,
  designWindowedSincLPF,
  gaussianPDF,
  uniformPDF,
  welchPSD,
} from '../dsp/math';
import { SignalChart } from '../components/SignalChart';
import { SIGNAL_COLORS } from '../components/signalColors';
import {
  InsightCallout,
  MetricTile,
  ModeSwitcher,
  SliderControl,
  type LearningMode,
} from '../components/LabUI';

type SignalProfile = 'gauss-white' | 'uniform-white' | 'ar1-low' | 'lpf-noise';
type LabTarget = 'inv1' | 'inv2' | 'inv3' | 'inv4' | 'inv5';

interface IntegratedAnalysisLabProps {
  onNavigate: (target: LabTarget) => void;
}

const DEFAULT_INT = {
  profile: 'ar1-low' as SignalProfile,
  variance: 1.0,
  arCoeff: 0.75,
  n: 2048,
  fs: 1000,
  seed: 42,
};

const PROFILE_INFO: Record<SignalProfile, { label: string; desc: string }> = {
  'gauss-white': {
    label: 'Gaussian White Noise',
    desc: 'Independent bell-curve samples with flat PSD across all frequencies.',
  },
  'uniform-white': {
    label: 'Uniform White Noise',
    desc: 'Bounded flat-box PDF with uncorrelated samples and flat PSD.',
  },
  'ar1-low': {
    label: 'Correlated AR(1) Noise',
    desc: 'Memory-rich Gaussian process x[n] = a·x[n−1] + w[n] with low-pass spectrum.',
  },
  'lpf-noise': {
    label: 'LPF-Shaped White Noise',
    desc: 'White Gaussian noise smoothed by a 150 Hz low-pass FIR filter.',
  },
};

export const IntegratedAnalysisLab: React.FC<IntegratedAnalysisLabProps> = ({ onNavigate }) => {
  const [mode, setMode] = useState<LearningMode>('experiment');
  const [params, setParams] = useState(DEFAULT_INT);

  const handleReset = () => setParams(DEFAULT_INT);
  const handleNewRealization = () =>
    setParams((p) => ({ ...p, seed: ((p.seed * 1664525 + 1013904223) % 9999) + 1 }));

  const data = useMemo(() => {
    const { profile, variance, arCoeff, n, fs, seed } = params;
    let w: number[];
    if (profile === 'gauss-white') {
      w = generateGaussianWhite(n, variance, seed, 0);
    } else if (profile === 'uniform-white') {
      w = generateUniformWhite(n, variance, seed, 0);
    } else if (profile === 'ar1-low') {
      const innov = Math.max(0.05, variance * (1 - arCoeff * arCoeff));
      w = generateAR1(n, arCoeff, innov, seed, 'gaussian');
    } else {
      const raw = generateGaussianWhite(n, variance, seed, 0);
      const lpf = designWindowedSincLPF(24, 150, fs);
      w = applyZeroPhaseFilter(raw, lpf);
    }

    const stats = computeStats(w);
    const hist = computeHistogram(w, 26);
    const pdfX: number[] = [];
    const pdfY: number[] = [];
    const x0 = hist.centers[0] - hist.binWidth;
    const x1 = hist.centers[hist.centers.length - 1] + hist.binWidth;
    for (let i = 0; i <= 80; i++) {
      const xv = x0 + (i / 80) * (x1 - x0);
      pdfX.push(xv);
      pdfY.push(
        profile === 'uniform-white'
          ? uniformPDF(xv, stats.mean, stats.variance)
          : gaussianPDF(xv, stats.mean, stats.variance)
      );
    }

    const rxx = autocorrelation(w, 20, 'normalized');
    const psd = welchPSD(w, fs, 128, 0.5);

    // Communication channel impact with this exact noise waveform added to a 40 Hz tone
    const commLen = Math.min(512, n);
    const clean = Array.from({ length: commLen }, (_, i) => Math.sin((2 * Math.PI * 40 * i) / fs));
    const noiseSlice = w.slice(0, commLen);
    const rx = clean.map((s, i) => s + noiseSlice[i]);
    const recFilter = designWindowedSincLPF(24, 90, fs);
    const filtered = applyZeroPhaseFilter(rx, recFilter);
    const snrIn = computeSNRdb(clean, noiseSlice);
    const snrOut = computeSNRdb(clean, filtered.map((v, i) => v - clean[i]));

    const viewLen = 140;
    const nAxis = Array.from({ length: viewLen }, (_, i) => i);

    return {
      wView: w.slice(0, viewLen),
      nAxis,
      stats,
      hist,
      pdfX,
      pdfY,
      rxx,
      psd,
      cleanView: clean.slice(0, viewLen),
      rxView: rx.slice(0, viewLen),
      filteredView: filtered.slice(0, viewLen),
      snrIn,
      snrOut,
      snrGain: snrOut - snrIn,
    };
  }, [params]);

  return (
    <section className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Final Integrated Analysis · Connecting All 5 Investigations
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            One Random Signal, Six Engineering Views
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl text-balance">
            Inspect the exact same random signal simultaneously through waveform, distribution, mean/variance, autocorrelation, PSD, and practical communication denoising.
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
        <InsightCallout title="How All Five Investigations Connect">
          <p>
            No single plot tells the full story of a random signal. <strong>Investigations 1–2</strong> reveal individual sample amplitudes and statistical certainty (mean, variance, PDF). <strong>Investigation 3</strong> reveals time-domain memory across lags (<span className="font-mono">Rxx[k]</span>). <strong>Investigation 4</strong> translates that memory into frequency-domain power (<span className="font-mono">Sx(f)</span>). <strong>Investigation 5</strong> shows why spectral overlap determines how well a digital filter can recover a useful message.
          </p>
        </InsightCallout>
      )}

      {mode === 'application' && (
        <InsightCallout title="Why Colored Noise Breaks Simple Denoising Assumptions">
          <p>
            Compare <strong>Gaussian White Noise</strong> with <strong>Correlated AR(1) Noise</strong> below at the exact same variance (<span className="font-mono">σ² ≈ 1.0</span>). When the noise is concentrated in the low-frequency band (overlapping our 40 Hz message!), a low-pass filter removes far less noise power—demonstrating why engineers always check both <strong>autocorrelation</strong> and <strong>PSD</strong> before designing a receiver filter.
          </p>
        </InsightCallout>
      )}

      {/* Profile Selector & Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(Object.keys(PROFILE_INFO) as SignalProfile[]).map((k) => {
          const active = params.profile === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setParams((p) => ({ ...p, profile: k }))}
              className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                active
                  ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-50 dark:hover:bg-slate-800/40'
              }`}
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                {PROFILE_INFO[k].label}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {PROFILE_INFO[k].desc}
              </div>
            </button>
          );
        })}
      </div>

      {params.profile === 'ar1-low' && (
        <div className="max-w-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3">
          <SliderControl
            id="int-ar"
            label="AR(1) Correlation Coefficient (a)"
            value={params.arCoeff}
            min={-0.88}
            max={0.88}
            step={0.04}
            format={(v) => v.toFixed(2)}
            onChange={(v) => setParams((p) => ({ ...p, arCoeff: v }))}
          />
        </div>
      )}

      {/* Unified Statistics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MetricTile
          label="Sample Mean μ̂"
          value={data.stats.mean.toFixed(4)}
          sublabel="Target = 0.0000"
        />
        <MetricTile
          label="Unbiased Variance s²"
          value={data.stats.variance.toFixed(4)}
          sublabel={`Std Dev σ̂ = ${data.stats.stdDev.toFixed(4)}`}
          tone="accent"
        />
        <MetricTile
          label="SNR Before LPF"
          value={`${data.snrIn.toFixed(2)} dB`}
          sublabel="40 Hz tone + this noise"
        />
        <MetricTile
          label="SNR After 90 Hz LPF"
          value={`${data.snrOut.toFixed(2)} dB`}
          sublabel={`Net gain: ${data.snrGain >= 0 ? '+' : ''}${data.snrGain.toFixed(2)} dB`}
          tone={data.snrGain > 2 ? 'positive' : 'warning'}
        />
      </div>

      {/* 4 Unified Domain Plots + Comm Channel Outcome */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SignalChart
          title="1. Time-Domain Waveform (Inv. 1)"
          subtitle={PROFILE_INFO[params.profile].label}
          xLabel="Sample index n"
          yLabel="Amplitude"
          height={215}
          precision={3}
          testId="chart-int-time"
          series={[
            {
              id: 'iw',
              label: 'w[n]',
              x: data.nAxis,
              y: data.wView,
              color: SIGNAL_COLORS.original,
              strokeWidth: 1.45,
            },
          ]}
        />

        <SignalChart
          title="2. Probability Distribution (Inv. 2)"
          subtitle="Normalized histogram vs. matching theoretical PDF"
          xLabel="Amplitude"
          yLabel="Density"
          height={215}
          precision={3}
          testId="chart-int-hist"
          series={[
            {
              id: 'ih',
              label: 'Histogram',
              x: data.hist.centers,
              y: data.hist.density,
              color: SIGNAL_COLORS.histogram,
              type: 'bar',
              barWidth: data.hist.binWidth * 0.88,
              opacity: 0.65,
            },
            {
              id: 'ip',
              label: 'PDF',
              x: data.pdfX,
              y: data.pdfY,
              color: SIGNAL_COLORS.pdfCurve,
              strokeWidth: 1.8,
            },
          ]}
        />

        <SignalChart
          title="3. Autocorrelation ρxx[k] (Inv. 3)"
          subtitle="Temporal memory across integer lags"
          xLabel="Lag k (samples)"
          yLabel="ρxx[k]"
          height={215}
          precision={3}
          testId="chart-int-rxx"
          series={[
            {
              id: 'ir',
              label: 'ρxx[k]',
              x: data.rxx.lags,
              y: data.rxx.values,
              color: SIGNAL_COLORS.correlation,
              type: 'stem',
            },
          ]}
        />

        <SignalChart
          title="4. Power Spectral Density (Inv. 4)"
          subtitle="Frequency distribution via Welch’s method"
          xLabel="Frequency (Hz)"
          yLabel="PSD (V²/Hz)"
          height={215}
          precision={5}
          testId="chart-int-psd"
          series={[
            {
              id: 'ipsd',
              label: 'Welch PSD',
              x: data.psd.frequencies,
              y: data.psd.psd,
              color: SIGNAL_COLORS.psdAfter,
              type: 'area',
              strokeWidth: 1.8,
            },
          ]}
        />
      </div>

      <SignalChart
        title="5. Effect on Practical Communication Channel (Inv. 5)"
        subtitle={`40 Hz tone corrupted by this exact noise, recovered with a 90 Hz FIR low-pass filter (ΔSNR = ${data.snrGain >= 0 ? '+' : ''}${data.snrGain.toFixed(2)} dB)`}
        xLabel="Sample index n"
        yLabel="Amplitude"
        height={230}
        precision={3}
        testId="chart-int-comm"
        series={[
          {
            id: 'ic-rx',
            label: 'Noisy r[n]',
            x: data.nAxis,
            y: data.rxView,
            color: SIGNAL_COLORS.received,
            strokeWidth: 1.15,
            opacity: 0.55,
          },
          {
            id: 'ic-clean',
            label: 'Clean s[n]',
            x: data.nAxis,
            y: data.cleanView,
            color: SIGNAL_COLORS.original,
            dashed: true,
            strokeWidth: 1.5,
          },
          {
            id: 'ic-filt',
            label: 'Filtered ŷ[n]',
            x: data.nAxis,
            y: data.filteredView,
            color: SIGNAL_COLORS.filtered,
            strokeWidth: 2,
          },
        ]}
      />

      {/* Direct Revisit Shortcuts */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
        <div className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
          Revisit Individual Investigations
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'inv1' as LabTarget, label: 'Inv. 1: Generation' },
            { id: 'inv2' as LabTarget, label: 'Inv. 2: Distributions' },
            { id: 'inv3' as LabTarget, label: 'Inv. 3: Autocorrelation' },
            { id: 'inv4' as LabTarget, label: 'Inv. 4: PSD' },
            { id: 'inv5' as LabTarget, label: 'Inv. 5: Noise Removal' },
          ].map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => onNavigate(btn.id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
            >
              {btn.label}
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
