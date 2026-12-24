import React, { useState } from 'react';
import { CheckSquare, Download, FileText, Printer } from 'lucide-react';
import { COLAB_NOTEBOOK_FILENAME, COLAB_NOTEBOOK_URL } from '../dsp/colabSnippets';

const CONCEPT_MAPPING = [
  {
    concept: 'Random signal generation',
    chapterRef: 'Chapter 9 (9.2–9.5, 9.53) · Exp 1',
    meaning: 'Generating Gaussian and Uniform sequences and comparing independent realizations with a fixed seed.',
    radarRole: 'Generates the additive white Gaussian receiver noise w[n] with reproducible seed = 9.',
  },
  {
    concept: 'Probability distributions',
    chapterRef: 'Guide Sec 3.2 · Chapter 9 (9.40–9.42) · Exp 2',
    meaning: 'Normalized empirical histograms compared against Gaussian bell-shaped and Uniform flat PDFs.',
    radarRole: 'Describes the amplitude spread of receiver thermal noise samples interfering with echoes.',
  },
  {
    concept: 'Mean and variance',
    chapterRef: 'Guide Sec 3.3 · Chapter 9 (9.6–9.14) · Exp 2',
    meaning: 'Expected level μ̂ and unbiased spread s² (N − 1 denominator) converging as N increases.',
    radarRole: 'Measures noise average power (P_n = σ_w² for zero-mean noise) and checks unbiased receiver bias.',
  },
  {
    concept: 'Autocorrelation',
    chapterRef: 'Guide Sec 3.4 · Chapter 9 (9.16–9.20) · Exp 3',
    meaning: 'Similarity R_X[k] = E{X[n]X[n−k]} between a signal and delayed versions of itself.',
    radarRole: 'Confirms receiver noise is uncorrelated across nonzero lags while pulses have sharp self-similarity.',
  },
  {
    concept: 'PSD',
    chapterRef: 'Guide Sec 3.5 · Chapter 9 (9.34–9.39) · Exp 4',
    meaning: 'Welch estimate of average power across frequency (Hz), linked to R_X[k] via Wiener–Khinchin.',
    radarRole: 'Verifies white receiver noise spreads power uniformly across the sampled bandwidth.',
  },
  {
    concept: 'Cross-correlation',
    chapterRef: 'Chapter 9 (9.23–9.30, 9.57.4) · Exp 5',
    meaning: 'Similarity R_xy[k] between transmitted reference x[n] and received signal y[n].',
    radarRole: 'Suppresses uncorrelated noise and reveals target echo peaks at the matching shift lag.',
  },
  {
    concept: 'Time delay',
    chapterRef: 'Chapter 9 (9.24–9.25, 9.28) · Exp 5',
    meaning: 'Relative sample offset k = argmax R_xy[k] converted to physical time τ = k / fs.',
    radarRole: 'Converts round-trip echo travel time directly into target distance R = c·τ / 2.',
  },
  {
    concept: 'SNR',
    chapterRef: 'Chapter 9 (9.50–9.52) · Exp 5',
    meaning: 'Signal-to-noise ratio 10·log₁₀(P_signal / P_noise) in decibels (dB).',
    radarRole: 'Quantifies Low, Medium, and High noise regimes to predict reliable target detection vs missed echoes.',
  },
];

const CHECKLIST_ITEMS = [
  'Experiment 1: Gaussian & Uniform sequences generated with fixed seed = 9 and two independent realizations.',
  'Experiment 2: Normalized histograms overlaid with theoretical PDFs; mean & unbiased variance (ddof = 1) compared for N = 100, 1,000, and 10,000.',
  'Experiment 3: White noise (a = 0.0) and AR(1) (a = 0.5, 0.9) autocorrelation with 500-sample transient discarded; biased & normalized estimators stated.',
  'Experiment 4: Welch PSD (fs = 1000 Hz, nperseg = 1024, 50% overlap, Hann window) plotted on consistent Hz axes and linked to Wiener–Khinchin.',
  'Experiment 5: Radar echo model y[n] = Σ A_i x[n − n_i] + w[n], 1 & 2 targets, blue/orange/red/purple plots, delay/range calculation, Low/Medium/High noise sweep, and honest limitations.',
  'Deliverable: Download and open DSP_Group9_Random_Signals_Radar_Complete.ipynb in Google Colab, select Runtime → Run all, and confirm every cell executes cleanly.',
];

export const CourseReportLab: React.FC = () => {
  const [members, setMembers] = useState([
    'Member 1 — Exp 1 & Signal Generation',
    'Member 2 — Exp 2 & Statistical Analysis',
    'Member 3 — Exp 3 & Autocorrelation',
    'Member 4 — Exp 4 & Welch PSD',
    'Member 5 — Exp 5 Radar & Final Report',
  ]);
  const [instructor, setInstructor] = useState('');
  const [submissionDate, setSubmissionDate] = useState('2026-12-24');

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
        )}</td><td>${escapeHtml(r.meaning)}</td><td>${escapeHtml(r.radarRole)}</td></tr>`
    ).join('\n');
    const membersHtml = members.map((m) => `<li>${escapeHtml(m)}</li>`).join('\n');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Group 9 DSP Report — Chapter 9 Random Signals &amp; Radar Detection</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 900px; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
  h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
  h2 { font-size: 1.1rem; margin-top: 1.75rem; border-bottom: 1px solid #cbd5e1; padding-bottom: 0.25rem; }
  table { width: 100%; border-collapse: collapse; font-size: 0.85rem; margin-top: 0.75rem; }
  th, td { border: 1px solid #cbd5e1; padding: 0.5rem; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
</style>
</head>
<body>
  <h1>DSP Group 9 Project Report — Chapter 9: Discrete-Time Random Signals</h1>
  <p><strong>Independent Investigation:</strong> Radar Target Detection Using Cross-Correlation<br/>
  <strong>Instructor:</strong> ${escapeHtml(instructor || '__________________________')}<br/>
  <strong>Submission Date:</strong> ${escapeHtml(submissionDate)}</p>

  <h2>Group Members &amp; Contributions</h2>
  <ul>${membersHtml}</ul>

  <h2>Course Concept to Radar Investigation Mapping</h2>
  <table>
    <thead><tr><th>Concept</th><th>Course Reference</th><th>Core Definition</th><th>Role in Radar Detection</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <h2>Scope &amp; Limitations</h2>
  <p>This report follows Chapter 9 and the Group 9 project guideline strictly. It uses a simple educational echo model with white Gaussian noise and cross-correlation time-delay estimation (R = c&middot;&tau;/2). Doppler processing, CFAR, SAR, wavelets, adaptive filtering, and spectrograms are intentionally excluded.</p>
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
            Deliverables · Mapping Table · Report Template · Google Colab Notebook
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Report, Mapping &amp; Colab Download
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Complete Group 9 reference linking all five Chapter 9 experiments to the Radar Target
            Detection investigation, plus the ready-to-run Google Colab notebook.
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
            Google Colab Notebook — {COLAB_NOTEBOOK_FILENAME}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Contains all 19 cells (8 Python code cells) covering Setup, Experiments 1–4,
            Experiment 5A/5B Radar Echo &amp; Noise Sweep, optional interactive ipywidgets, the
            8-row comparison table, limitations, and submission checklist. Python syntax was checked
            locally with <span className="font-mono">ast.parse</span>; upload the file to Google
            Colab and run <span className="font-mono">Runtime → Run all</span> to generate the
            matplotlib plots with NumPy and SciPy.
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

      {/* Required 8-Row Concept Mapping Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Chapter 9 Concept-to-Radar Mapping Table
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4 font-semibold">Concept</th>
                <th className="py-2.5 px-3 font-semibold">Course Reference</th>
                <th className="py-2.5 px-3 font-semibold">Core Meaning</th>
                <th className="py-2.5 px-4 font-semibold">Role in Radar Detection</th>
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
                  <td className="py-3 px-4 leading-relaxed">{row.radarRole}</td>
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
              <li key={item} className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <CheckSquare className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
};
