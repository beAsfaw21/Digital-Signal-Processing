import React from 'react';
import { ArrowRight } from 'lucide-react';

export interface CourseIntroTheoryProps {
  onNavigate: (labId: 'exp1' | 'exp2' | 'exp3' | 'exp4' | 'exp5' | 'apps' | 'report') => void;
}

const TERMINOLOGY = [
  { term: 'Deterministic signal', notation: 'x[n] = A cos(ω₀n + φ)', meaning: 'Completely predictable for every sample index n by a mathematical rule.' },
  { term: 'Random variable', notation: 'X', meaning: 'Numerical outcome of a single random experiment whose exact value is uncertain before observation.' },
  { term: 'Random process', notation: 'X[n]', meaning: 'Collection of random variables indexed by discrete sample number n.' },
  { term: 'Realization', notation: 'x[n] = {x[0], x[1], …}', meaning: 'One particular observed sequence produced by a single run of a random process.' },
  { term: 'Wide-sense stationary (WSS)', notation: 'E{X[n]} = μ_X, R_X[k]', meaning: 'Constant mean and an autocorrelation that depends only on lag k, not on absolute time n.' },
];

const CORE_EQUATIONS = [
  {
    title: 'Gaussian & Uniform PDFs',
    formula: 'f_G(x) = (1 / √(2πσ²)) · exp(−(x − μ)² / (2σ²))    |    f_U(x) = 1 / (b − a),  a ≤ x ≤ b',
    variables: 'μ = mean, σ² = variance, a = lower limit, b = upper limit.',
    ref: 'Guide Sec. 3.2 · Ch. 9.40',
  },
  {
    title: 'Sample Mean & Unbiased Sample Variance',
    formula: 'μ̂_X = (1 / N) Σ x[n]    |    s_X² = (1 / (N − 1)) Σ (x[n] − μ̂_X)²    |    s_X = √(s_X²)',
    variables: 'N = sample count; denominator (N − 1) gives an unbiased variance estimate (NumPy ddof = 1).',
    ref: 'Guide Sec. 3.3 · Ch. 9.6–9.9',
  },
  {
    title: 'Autocorrelation & Normalized Autocorrelation',
    formula: 'R_X[k] = E{X[n] X[n − k]}    |    ρ_X[k] = R_X[k] / R_X[0]    (|ρ_X[k]| ≤ 1)',
    variables: 'k = time lag (samples). At k = 0, R_X[0] = E{X²[n]} equals total average signal power.',
    ref: 'Guide Sec. 3.4 · Ch. 9.16–9.19',
  },
  {
    title: 'Cross-Correlation for Time-Delay Estimation',
    formula: 'R_xy[k] = E{X[n] Y[n − k]}    |    τ = k_peak / f_s    |    R = c · τ / 2',
    variables: 'x[n] = reference pulse, y[n] = received signal, f_s = sampling rate (Hz), c = 3×10⁸ m/s.',
    ref: 'Ch. 9.23–9.25 · 9.57.4',
  },
  {
    title: 'Power Spectral Density (Wiener–Khinchin)',
    formula: 'S_X(e^{jω}) = Σ_{k=−∞}^{∞} R_X[k] e^{−jωk}    |    P_X = (1 / 2π) ∫ S_X(e^{jω}) dω',
    variables: 'Describes how average signal power is distributed across frequency; estimated via Welch’s method.',
    ref: 'Guide Sec. 3.5 · Ch. 9.34–9.37',
  },
  {
    title: 'Signal-to-Noise Ratio (SNR)',
    formula: 'SNR = P_S / P_N    |    SNR_dB = 10 · log₁₀(P_S / P_N)',
    variables: 'P_S = mean-square power of the desired signal, P_N = mean-square power of the additive noise.',
    ref: 'Ch. 9.50–9.52',
  },
];

const LAB_ROADMAP: {
  id: 'exp1' | 'exp2' | 'exp3' | 'exp4' | 'exp5' | 'apps' | 'report';
  label: string;
  title: string;
  summary: string;
}[] = [
  { id: 'exp1', label: 'Exp 1', title: 'Random-Signal Generation', summary: 'Gaussian & Uniform sequences with fixed seed and two independent realizations.' },
  { id: 'exp2', label: 'Exp 2', title: 'Probability Distributions & Stats', summary: 'Normalized histograms, theoretical PDF overlays, and N = 100 / 1,000 / 10,000 convergence.' },
  { id: 'exp3', label: 'Exp 3', title: 'Autocorrelation Analysis', summary: 'White noise vs AR(1) temporal dependence, waveforms, lag 0 vs nonzero lags.' },
  { id: 'exp4', label: 'Exp 4', title: 'Power Spectral Density', summary: 'Welch PSD on consistent Hz axes linking time-domain correlation to frequency content.' },
  { id: 'exp5', label: 'Exp 5', title: 'Independent Investigations (A, B, C)', summary: 'Audio & noise filtering, video frame brightness analysis, and radar echo detection.' },
  { id: 'apps', label: 'Apps', title: 'Real-World Applications', summary: 'How Chapter 9 models communications, audio, sensors, video, radar/sonar, and ECG/EEG.' },
  { id: 'report', label: 'Report', title: 'Results, Contributions & Colab', summary: 'Final Group 9 report, mapping table, checklist, HTML/PDF export, and .ipynb download.' },
];

export const CourseIntroTheory: React.FC<CourseIntroTheoryProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Section 1 · Group 9 Project Overview · Chapter 9 Sections 9.1–9.5
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Introduction &amp; Theory — Discrete-Time Random Signals
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            Real-world engineering signals almost always include uncertainty—such as thermal noise in
            circuits, sensor measurement errors, or background noise in recordings. Because these
            values cannot be predicted sample by sample, Chapter 9 describes them statistically using
            probability distributions, mean, variance, autocorrelation, cross-correlation, power
            spectral density (PSD), and signal-to-noise ratio (SNR).
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('exp1')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 hover:bg-slate-800 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 cursor-pointer whitespace-nowrap shrink-0"
        >
          Start Experiment 1
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Deterministic vs Random & Key Distinction Note */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Project Objectives (Group 9 Guideline)
          </h2>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            <li>Generate reproducible Gaussian and Uniform random sequences using fixed seeds.</li>
            <li>Estimate mean, unbiased variance (ddof = 1), and empirical probability distributions.</li>
            <li>Distinguish between deterministic signals, random processes, and individual realizations.</li>
            <li>Estimate and interpret autocorrelation for white noise and correlated AR(1) signals.</li>
            <li>Estimate power spectral density using Welch’s method on consistent Hz axes.</li>
            <li>Examine how sample length N and model parameters affect estimation accuracy.</li>
            <li>Connect time-domain correlation directly to frequency-domain spectral shape.</li>
            <li>Apply Chapter 9 tools to practical audio, video brightness, and radar echo investigations.</li>
          </ol>
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Key Chapter 9 Distinction: “White” vs “Gaussian”
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Students often treat <em>white noise</em> and <em>Gaussian noise</em> as synonyms, but
            they describe two independent properties (Chapter 9, Section 9.42):
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-3">
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                Gaussian (Amplitude PDF)
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Describes <strong>how sample values are distributed</strong> (bell curve around μ).
                A Gaussian signal can be correlated across time (not white).
              </p>
            </div>
            <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 p-3">
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">
                White (Correlation / PSD)
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Describes <strong>time independence and flat frequency power</strong> (R_W[k] = σ²δ[k]).
                A white sequence can be Uniform, not necessarily Gaussian.
              </p>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            Scope note: This laboratory stays strictly within Chapter 9 fundamentals—no spectrograms,
            wavelets, adaptive filters, Doppler/CFAR/SAR, or machine learning are included.
          </p>
        </section>
      </div>

      {/* Terminology Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Core Terminology &amp; Notation
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4 font-semibold">Term</th>
                <th className="py-2.5 px-3 font-semibold">Notation</th>
                <th className="py-2.5 px-4 font-semibold">Meaning</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-slate-700 dark:text-slate-300">
              {TERMINOLOGY.map((row) => (
                <tr key={row.term}>
                  <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {row.term}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                    {row.notation}
                  </td>
                  <td className="py-2.5 px-4 leading-relaxed">{row.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Core Equations Grid */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Chapter 9 Equation Reference
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {CORE_EQUATIONS.map((eq) => (
            <div
              key={eq.title}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {eq.title}
                </h3>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                  {eq.ref}
                </span>
              </div>
              <div className="font-mono text-xs text-sky-800 dark:text-sky-300 bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 rounded px-2.5 py-2 overflow-x-auto">
                {eq.formula}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {eq.variables}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Laboratory Roadmap */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Laboratory Sections
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {LAB_ROADMAP.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 hover:border-sky-400 dark:hover:border-sky-500 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-semibold text-sky-700 dark:text-sky-400">
                  {item.label}
                </span>
                <ArrowRight
                  className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                {item.title}
              </div>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.summary}
              </p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
