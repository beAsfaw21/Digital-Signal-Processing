import React, { useState } from 'react';
import { CheckSquare, Download, FileText, Printer } from 'lucide-react';
import { COLAB_NOTEBOOK_FILENAME, COLAB_NOTEBOOK_URL } from '../dsp/colabSnippets';

const CONCEPT_MAPPING = [
  {
    concept: 'Random signal generation',
    chapterRef: 'Ch. 9 (9.2–9.5, 9.53) · Exp 1',
    meaning: 'Generating Gaussian and Uniform sequences and comparing two independent realizations with a fixed seed.',
    role: 'Models receiver thermal noise, sensor fluctuations, and reproducible experiments (seed = 9).',
  },
  {
    concept: 'Probability distributions',
    chapterRef: 'Guide Sec 3.2 · Ch. 9 (9.40–9.42) · Exp 2',
    meaning: 'Normalized empirical histograms overlaid with Gaussian bell-shaped and Uniform flat theoretical PDFs.',
    role: 'Distinguishes amplitude distribution ("Gaussian") from spectral flatness ("white").',
  },
  {
    concept: 'Mean & unbiased variance',
    chapterRef: 'Guide Sec 3.3 · Ch. 9 (9.6–9.14) · Exp 2',
    meaning: 'Sample mean μ̂ and unbiased sample variance s² (N − 1 denominator) converging across N = 100, 1,000, 10,000.',
    role: 'Quantifies DC level and noise power in audio (5A), video frame brightness (5B), and radar noise (5C).',
  },
  {
    concept: 'Autocorrelation',
    chapterRef: 'Guide Sec 3.4 · Ch. 9 (9.16–9.20) · Exp 3 & 5B',
    meaning: 'Similarity R_X[k] = E{X[n]X[n−k]} and normalized ρ_X[k] = R_X[k]/R_X[0] vs lag k.',
    role: 'Separates white noise from AR(1) memory and detects periodic flicker in video frame brightness (5B).',
  },
  {
    concept: 'Power Spectral Density (Welch)',
    chapterRef: 'Guide Sec 3.5 · Ch. 9 (9.34–9.39) · Exp 4 & 5A',
    meaning: 'Distribution of average power over Hz using Hann-windowed overlapping segments (Wiener–Khinchin pair).',
    role: 'Confirms white noise flatness and measures high-frequency attenuation after Butterworth LPF filtering (5A).',
  },
  {
    concept: 'Basic low-pass filtering',
    chapterRef: 'Ch. 9 (9.43–9.49, 9.58) · Exp 5A',
    meaning: 'Output PSD follows S_Y(e^{jω}) = |H(e^{jω})|² S_W(e^{jω}) with reduced broadband noise variance.',
    role: 'Filters noisy audio signals before/after comparison using waveform, variance, Welch PSD, and SNR (5A).',
  },
  {
    concept: 'Cross-correlation & delay',
    chapterRef: 'Ch. 9 (9.23–9.30, 9.57.4) · Exp 5C',
    meaning: 'Similarity R_xy[k] between transmitted pulse x[n] and received signal y[n] to estimate lag k_peak.',
    role: 'Converts echo round-trip travel time τ = k_peak / f_s directly into radar target range R = c·τ / 2 (5C).',
  },
  {
    concept: 'Signal-to-Noise Ratio (SNR)',
    chapterRef: 'Ch. 9 (9.50–9.52) · Exp 5A, 5B, 5C',
    meaning: 'Relative signal quality SNR_dB = 10·log₁₀(P_signal / P_noise) in decibels.',
    role: 'Evaluates filtering gain (5A), video sensor noise impact (5B), and radar detection reliability (5C).',
  },
];

const CHECKLIST_ITEMS = [
  'Section 1 (Introduction & Theory): Core Chapter 9 definitions, white vs Gaussian distinction, and fundamental equations documented.',
  'Experiment 1: Gaussian & Uniform sequences generated with fixed seed = 9 and two independent realizations plotted vs sample index.',
  'Experiment 2: Normalized histograms overlaid with theoretical PDFs; mean & unbiased variance (ddof = 1) compared for N = 100, 1,000, and 10,000.',
  'Experiment 3: White noise (a = 0.0) and AR(1) (a = 0.5, adjustable) with 500-sample burn-in, original signal shift plot, zero-lag/max metrics, and estimator convention stated.',
  'Experiment 4: Welch PSD (Hann window, configurable f_s, nperseg, overlap) on consistent Hz axes linked to Wiener–Khinchin.',
  'Experiment 5A (Audio): Upload or built-in audio, Gaussian noise, clean/noisy/filtered playback, mean/var/SNR, Welch PSD, Butterworth LPF (no spectrogram).',
  'Experiment 5B (Video Brightness): Local video or synthetic 1D frame-mean brightness (0.299R + 0.587G + 0.114B), noise, mean/var/SNR, autocorrelation (no CV/ML).',
  'Experiment 5C (Radar Echo): 1 & 2 targets, 4-color Tx/Rx/noise/R_xy plots, delay/range R = cτ/2, Low/Medium/High noise sweep, and limitations (no Doppler/CFAR/SAR).',
  'Deliverable: Download DSP_Group9_Random_Signals_Radar_Complete.ipynb, open in Google Colab, click Runtime → Run all, and review every figure and output.',
];

export const CourseReportLab: React.FC = () => {
  const [members, setMembers] = useState([
    'Member 1 — Intro, Theory & Exp 1 Generation',
    'Member 2 — Exp 2 Distributions & Statistics',
    'Member 3 — Exp 3 Autocorrelation & Exp 5B Video',
    'Member 4 — Exp 4 Welch PSD & Exp 5A Audio',
    'Member 5 — Exp 5C Radar, Apps & Final Report',
  ]);
  const [instructor, setInstructor] = useState('');
  const [submissionDate, setSubmissionDate] = useState('2026-12-25');

  const updateMember = (idx: number, val: string) => {
    setMembers((prev) => prev.map((m, i) => (i === idx ? val : m)));
  };

  const escapeHtml = (text: string) =>
    text.replace(/[&<>"']/g, (ch) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch)
    );

  const handleDownloadHtml = () => {
    const rowsHtml = CONCEPT_MAPPING.map(
      (r) =>
        `<tr><td><strong>${escapeHtml(r.concept)}</strong></td><td>${escapeHtml(
          r.chapterRef
        )}</td><td>${escapeHtml(r.meaning)}</td><td>${escapeHtml(r.role)}</td></tr>`
    ).join('\n');
    const membersHtml = members.map((m) => `<li>${escapeHtml(m)}</li>`).join('\n');
    const checksHtml = CHECKLIST_ITEMS.map((c) => `<li>${escapeHtml(c)}</li>`).join('\n');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Group 9 DSP Report — Chapter 9: Discrete-Time Random Signals</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 920px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
  h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
  h2 { font-size: 1.1rem; margin-top: 1.75rem; border-bottom: 1px solid #cbd5e1; padding-bottom: 0.25rem; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85rem; margin-top: 0.75rem; }
  th, td { border: 1px solid #cbd5e1; padding: 0.5rem; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
</style>
</head>
<body>
  <h1>DSP Group 9 Project Report — Chapter 9: Discrete-Time Random Signals</h1>
  <p><strong>Practical Investigations (Experiment 5):</strong> 5A Audio Signal &amp; Noise Analysis · 5B Video Frame Brightness · 5C Radar Echo Detection<br/>
  <strong>Instructor:</strong> ${escapeHtml(instructor || '__________________________')}<br/>
  <strong>Submission Date:</strong> ${escapeHtml(submissionDate)}</p>

  <h2>Group Members &amp; Contributions</h2>
  <ul>${membersHtml}</ul>

  <h2>Course Concept to Practical Investigation Mapping</h2>
  <table>
    <thead><tr><th>Concept</th><th>Course Reference</th><th>Core Meaning</th><th>Role in Experiments 5A / 5B / 5C</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <h2>Scope &amp; Limitations</h2>
  <p>This report strictly follows Chapter 9 and the Group 9 project guideline. Spectrograms, waterfall plots, Doppler processing, CFAR, SAR, radar imaging, machine learning, neural networks, wavelets, adaptive filtering, object recognition, and optical flow are intentionally excluded.</p>
  <p><strong>Key limitations:</strong> 5A uses a fixed low-pass Butterworth filter that cannot remove in-band noise overlapping speech frequencies; 5B spatially averages each entire video frame and therefore hides local motion; 5C uses a simplified stationary white-noise echo model where high noise can cause cross-correlation peak errors.</p>

  <h2>Submission Checklist</h2>
  <ul>${checksHtml}</ul>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'DSP_Group9_Chapter9_Report.html';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Section 8 · Results, Conclusions, Report Template &amp; Colab Download
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Results, Conclusions &amp; Colab Notebook
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Complete Group 9 reference mapping all Chapter 9 concepts to Experiments 1–4 and all
            three Experiment 5 investigations (5A Audio, 5B Video Brightness, 5C Radar Echo
            Detection).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleDownloadHtml}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Download HTML Report
          </button>
        </div>
      </div>

      {/* Download Colab Notebook Callout */}
      <section className="rounded-lg border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Complete Google Colab Notebook — {COLAB_NOTEBOOK_FILENAME}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Covers all 8 sections: Introduction &amp; Theory, Setup (<span className="font-mono">seed = 9</span>),
            Experiments 1–4, Experiment 5A (Audio &amp; Noise + Butterworth LPF), 5B (Video Frame
            Brightness), 5C (Radar Echo Detection &amp; Noise Sweep), optional <span className="font-mono">ipywidgets</span>
            controls, Real-World Applications, limitations, and submission checklist. Python syntax
            was checked locally with <span className="font-mono">ast.parse</span>; upload to Google
            Colab and run <span className="font-mono">Runtime → Run all</span> to execute with
            NumPy, SciPy, and Matplotlib.
          </p>
        </div>
        <a
          href={COLAB_NOTEBOOK_URL}
          download={COLAB_NOTEBOOK_FILENAME}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-sky-700 hover:bg-sky-800 text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Download Colab .ipynb
        </a>
      </section>

      {/* Conclusions & Strict Scope Box */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Key Conclusions Across All 5 Experiments
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-disc pl-4">
            <li>Independent realizations differ sample by sample while sharing the same underlying probability distribution (Exp 1).</li>
            <li>Sample mean and unbiased variance (<span className="font-mono">ddof = 1</span>) converge toward theoretical parameters as N increases from 100 to 10,000 (Exp 2).</li>
            <li>White noise stays near zero at nonzero lags while AR(1) correlation decays as a^|k|, directly shaping its Welch PSD via Wiener–Khinchin (Exp 3 &amp; 4).</li>
            <li>Basic low-pass filtering reduces high-frequency audio noise variance and raises SNR (5A); frame-mean autocorrelation exposes lighting flicker (5B); cross-correlation extracts radar target delays and ranges even in noisy echoes (5C).</li>
          </ul>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Honest Limitations &amp; Chapter 9 Scope
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-disc pl-4">
            <li><strong>5A Audio:</strong> A fixed Butterworth low-pass filter cannot suppress in-band noise overlapping desired speech frequencies.</li>
            <li><strong>5B Video:</strong> Spatially averaging every frame removes local motion details inside the image.</li>
            <li><strong>5C Radar:</strong> Assumes stationary white Gaussian noise and known pulse shape; severe noise degrades peak lag detection.</li>
            <li><strong>Strict scope:</strong> No spectrograms, waterfalls, Doppler, CFAR, SAR, radar imaging, machine learning, wavelets, adaptive filters, or optical flow are used.</li>
          </ul>
        </div>
      </section>

      {/* Required 8-Row Concept Mapping Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Chapter 9 Concept-to-Investigation Mapping Table
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4 font-semibold">Concept</th>
                <th className="py-2.5 px-3 font-semibold">Course Reference</th>
                <th className="py-2.5 px-3 font-semibold">Core Meaning</th>
                <th className="py-2.5 px-4 font-semibold">Role in Exp 5A / 5B / 5C</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-slate-700 dark:text-slate-300">
              {CONCEPT_MAPPING.map((row) => (
                <tr key={row.concept}>
                  <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {row.concept}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                    {row.chapterRef}
                  </td>
                  <td className="py-3 px-3 leading-relaxed">{row.meaning}</td>
                  <td className="py-3 px-4 leading-relaxed">{row.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Editable Group Report Header */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Group 9 Cover Sheet Details
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Instructor
              </span>
              <input
                type="text"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder="Instructor name"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Submission Date
              </span>
              <input
                type="date"
                value={submissionDate}
                onChange={(e) => setSubmissionDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Group Members &amp; Contributions
            </div>
            {members.map((m, idx) => (
              <input
                key={idx}
                type="text"
                value={m}
                onChange={(e) => updateMember(idx, e.target.value)}
                aria-label={`Group member ${idx + 1}`}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Submission Checklist
          </h3>
          <ul className="space-y-2.5">
            {CHECKLIST_ITEMS.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
              >
                <CheckSquare
                  className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
};
