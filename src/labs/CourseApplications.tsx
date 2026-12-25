import React from 'react';
import { ArrowRight } from 'lucide-react';

export interface CourseApplicationsProps {
  onNavigate: (labId: 'exp5' | 'report', subLab?: 'audio' | 'video' | 'radar') => void;
}

const APPLICATIONS = [
  {
    domain: 'Digital Communication',
    ref: 'Chapter 9 · Section 9.57.1',
    model: 'r[n] = s[n] + w[n]',
    concepts: ['Gaussian PDF', 'Mean & Variance', 'SNR (dB)', 'PSD'],
    description:
      'Transmitted digital symbols s[n] are corrupted by thermal receiver noise and channel interference w[n]. Engineers model w[n] as zero-mean Gaussian noise and evaluate receiver reliability directly from SNR = P_S / P_N.',
    example: 'Choosing transmit power so received SNR stays above the threshold required for low bit errors.',
  },
  {
    domain: 'Speech & Audio Processing',
    ref: 'Chapter 9 · Section 9.57.2',
    model: 'x[n] = s[n] + w[n] → Low-Pass Filter → y[n]',
    concepts: ['PSD (Welch)', 'Variance', 'SNR (dB)', 'Low-Pass Filtering'],
    description:
      'Real recordings capture environmental hiss, microphone noise, and electrical interference alongside speech. Comparing PSD before and after a basic low-pass filter reveals how high-frequency noise power is reduced while preserving lower-frequency speech content.',
    example: 'Explore this interactively in Experiment 5A (Audio Signal & Noise Analysis).',
    jumpLabel: 'Open Exp 5A',
    subLab: 'audio' as const,
  },
  {
    domain: 'Sensor Systems',
    ref: 'Chapter 9 · Section 9.57.3',
    model: 'x[n] = s[n] + w[n]',
    concepts: ['Sample Mean', 'Unbiased Variance', 'Autocorrelation'],
    description:
      'Temperature, pressure, and voltage sensors rarely produce noiseless outputs. Mean detects constant DC bias/offset, variance quantifies measurement spread, and autocorrelation shows whether noise samples are independent or slowly drifting.',
    example: 'Separating genuine physical changes from random sensor jitter across N repeated readings.',
  },
  {
    domain: 'Video Brightness Measurement',
    ref: 'Chapter 9 · Sensor Time-Series Extension',
    model: 'b[n] = mean(0.299R + 0.587G + 0.114B) + w[n]',
    concepts: ['Mean & Variance', 'Additive Noise', 'Autocorrelation'],
    description:
      'Treating the average brightness of each video frame as a 1D discrete-time sequence b[n] connects video directly to Chapter 9 without complex computer vision. Autocorrelation highlights periodic lamp flicker or slow scene illumination drift even in the presence of random measurement noise.',
    example: 'Explore this interactively in Experiment 5B (Video Brightness Signal Analysis).',
    jumpLabel: 'Open Exp 5B',
    subLab: 'video' as const,
  },
  {
    domain: 'Radar & Sonar Echo Detection',
    ref: 'Chapter 9 · Section 9.57.4',
    model: 'y[n] = Σ A_i · x[n − n_i] + w[n]',
    concepts: ['Cross-Correlation', 'Time Delay', 'Range R = cτ/2', 'SNR (dB)'],
    description:
      'A known pulse x[n] is transmitted and returns as a delayed, attenuated echo buried in noise. Cross-correlating y[n] with x[n] averages down zero-mean uncorrelated noise and produces a sharp peak at the echo lag k, yielding range R = c·τ / 2.',
    example: 'Explore this interactively in Experiment 5C (Radar Echo Detection).',
    jumpLabel: 'Open Exp 5C',
    subLab: 'radar' as const,
  },
  {
    domain: 'Biomedical Signals (ECG & EEG)',
    ref: 'Chapter 9 · Section 9.57.5',
    model: 'x[n] = s_bio[n] + w[n]',
    concepts: ['Variance', 'Autocorrelation', 'PSD', 'SNR (dB)'],
    description:
      'Biological measurements such as electrocardiograms (ECG) and electroencephalograms (EEG) vary naturally from beat to beat and pick up muscle/electrode noise. Statistical averages, correlation, and PSD help characterize signal quality before simple filtering.',
    example: 'Checking PSD to distinguish slow cardiac rhythms from broadband high-frequency noise.',
  },
];

export const CourseApplications: React.FC<CourseApplicationsProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Section 7 · Chapter 9 Section 9.57
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Real-World Applications of Random Signals
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            How the mathematical tools in Chapter 9—mean, variance, probability distributions,
            autocorrelation, cross-correlation, Welch PSD, and SNR—solve everyday engineering
            problems across communication, audio, sensors, video, radar/sonar, and biomedical DSP.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('exp5')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-slate-900 hover:bg-slate-800 text-white dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 cursor-pointer whitespace-nowrap shrink-0"
        >
          Open Experiment 5
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {APPLICATIONS.map((app) => (
          <article
            key={app.domain}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {app.domain}
              </h3>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {app.ref}
              </span>
            </div>

            <div className="font-mono text-xs text-sky-800 dark:text-sky-300 bg-slate-50 dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800 rounded px-2.5 py-1.5">
              {app.model}
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {app.description}
            </p>

            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              <strong className="text-slate-700 dark:text-slate-300">Chapter 9 tools:</strong>{' '}
              {app.concepts.join(' · ')}
            </div>

            <div className="mt-auto pt-2.5 border-t border-slate-100 dark:border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                {app.example}
              </span>
              {app.jumpLabel && (
                <button
                  type="button"
                  onClick={() => onNavigate('exp5', app.subLab)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  {app.jumpLabel}
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      {/* Concise summary connecting Experiments 1-4 to real-world systems */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Connecting Theory to Practical Design Trade-Offs
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Across all six domains above, random-signal analysis guides the same fundamental engineering
          balance: <strong>removing unwanted noise without distorting the useful signal</strong>.
          Low-pass filtering reduces high-frequency variance in audio and sensor readings, while
          cross-correlation raises echo visibility in radar and sonar whenever the transmitted shape
          is known. Understanding noise distribution, correlation, and PSD tells engineers which tool
          works best and where its limits lie.
        </p>
      </section>
    </div>
  );
};
