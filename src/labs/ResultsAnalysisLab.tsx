import React, { useMemo } from 'react';
import { ArrowRight, Download, Printer } from 'lucide-react';
import { useAudioLab } from '../context/AudioLabContext';
import { computeStats, welchPSD } from '../dsp/math';
import { findSpectralPeaks } from '../dsp/audioMath';
import { downloadTextFile } from '../audio/audioEngine';
import { MetricTile } from '../components/LabUI';
import { LabNavTarget } from './AudioWorkbench';

export const ResultsAnalysisLab: React.FC<{
  onNavigate: (target: LabNavTarget) => void;
}> = ({ onNavigate }) => {
  const {
    recording,
    activeSamples,
    mixedAudio,
    filteredAudio,
    noiseConfig,
    filterValidation,
    comparisonMetrics,
    exp1Snapshot,
    exp2Snapshot,
    exp3Snapshot,
    exp4Snapshot,
  } = useAudioLab();

  const fs = recording.sampleRate;
  const cap = Math.min(activeSamples.length, 32768);
  const audioStats = useMemo(() => computeStats(Array.from(activeSamples.subarray(0, cap))), [activeSamples, cap]);
  const noisyStats = useMemo(() => computeStats(Array.from(mixedAudio.noisy.subarray(0, cap))), [mixedAudio.noisy, cap]);
  const filtStats = useMemo(() => computeStats(Array.from(filteredAudio.subarray(0, cap))), [filteredAudio, cap]);
  const psdOrig = useMemo(() => welchPSD(Array.from(activeSamples.subarray(0, cap)), fs, 512, 0.5, 'hann'), [activeSamples, cap, fs]);
  const topPeaks = useMemo(() => findSpectralPeaks(psdOrig, 4), [psdOrig]);

  const sourceTag = recording.sourceType === 'uploaded' ? 'Uploaded real audio' : 'Built-in test signal';

  const generateHtmlReport = () => {
    const now = new Date().toLocaleString();
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>DSP LAB — Chapter 9 Results Report</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; max-width: 960px; margin: 32px auto; padding: 0 24px; line-height: 1.5; }
  h1 { font-size: 24px; margin-bottom: 4px; }
  h2 { font-size: 16px; margin-top: 28px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
  .meta { color: #475569; font-size: 13px; margin-bottom: 24px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
  th { background: #f8fafc; font-weight: 600; }
  td.num, th.num { text-align: right; font-family: ui-monospace, Menlo, monospace; }
  .callout { background: #f1f5f9; border-radius: 6px; padding: 12px 14px; font-size: 13px; margin-top: 12px; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
  <h1>DSP LAB — Random Signals &amp; Audio Processing Report</h1>
  <div class="meta">Group 9 · Chapter 9: Discrete-Time Random Signals · Generated ${now}</div>

  <h2>Active Recording Metadata</h2>
  <table>
    <tr><th>File / Recording</th><td>${recording.name.replace(/</g, '&lt;')}</td><th>Source Type</th><td>${sourceTag}</td></tr>
    <tr><th>Sample Rate</th><td class="num">${fs.toLocaleString()} Hz</td><th>Duration</th><td class="num">${recording.duration.toFixed(3)} s</td></tr>
    <tr><th>Total Samples</th><td class="num">${recording.numSamples.toLocaleString()}</td><th>Channels</th><td>${recording.numChannels === 2 ? 'Stereo (2 ch)' : 'Mono (1 ch)'}</td></tr>
  </table>

  <h2>Experiment 1 — Random Signal Generation (Generated Test Signal)</h2>
  ${
    exp1Snapshot
      ? `<table><tr><th>Distribution</th><th>N</th><th class="num">Target Mean / Var</th><th class="num">Realization 1 Mean / Var</th><th class="num">Realization 2 Mean / Var</th></tr>
         <tr><td>${exp1Snapshot.distribution}</td><td>${exp1Snapshot.n}</td><td class="num">${exp1Snapshot.mean.toFixed(3)} / ${exp1Snapshot.variance.toFixed(3)}</td><td class="num">${exp1Snapshot.r1Mean.toFixed(4)} / ${exp1Snapshot.r1Var.toFixed(4)}</td><td class="num">${exp1Snapshot.r2Mean.toFixed(4)} / ${exp1Snapshot.r2Var.toFixed(4)}</td></tr></table>`
      : `<p class="callout">Visit Experiment 1 to record custom parameters. Live audio injection currently uses seed <strong>${noiseConfig.seed}</strong> (${noiseConfig.type} noise).</p>`
  }

  <h2>Experiment 2 — Statistical Properties (${sourceTag})</h2>
  <table>
    <tr><th>Signal</th><th class="num">Mean</th><th class="num">Unbiased Variance</th><th class="num">Std Dev</th><th class="num">Min</th><th class="num">Max</th><th class="num">RMS</th><th class="num">Power</th></tr>
    <tr><td>Original s[n]</td><td class="num">${audioStats.mean.toFixed(5)}</td><td class="num">${audioStats.variance.toFixed(5)}</td><td class="num">${audioStats.stdDev.toFixed(5)}</td><td class="num">${audioStats.min.toFixed(4)}</td><td class="num">${audioStats.max.toFixed(4)}</td><td class="num">${audioStats.rms.toFixed(5)}</td><td class="num">${audioStats.power.toFixed(5)}</td></tr>
    <tr><td>Noisy r[n]</td><td class="num">${noisyStats.mean.toFixed(5)}</td><td class="num">${noisyStats.variance.toFixed(5)}</td><td class="num">${noisyStats.stdDev.toFixed(5)}</td><td class="num">${noisyStats.min.toFixed(4)}</td><td class="num">${noisyStats.max.toFixed(4)}</td><td class="num">${noisyStats.rms.toFixed(5)}</td><td class="num">${noisyStats.power.toFixed(5)}</td></tr>
    <tr><td>Filtered ŷ[n]</td><td class="num">${filtStats.mean.toFixed(5)}</td><td class="num">${filtStats.variance.toFixed(5)}</td><td class="num">${filtStats.stdDev.toFixed(5)}</td><td class="num">${filtStats.min.toFixed(4)}</td><td class="num">${filtStats.max.toFixed(4)}</td><td class="num">${filtStats.rms.toFixed(5)}</td><td class="num">${filtStats.power.toFixed(5)}</td></tr>
  </table>

  <h2>Experiment 3 — Autocorrelation &amp; Cross-Correlation</h2>
  <p class="callout">${
    exp3Snapshot
      ? `Source: ${exp3Snapshot.sourceLabel} · Estimator: ${exp3Snapshot.normMode} · Rxx[${exp3Snapshot.selectedLag}] = ${exp3Snapshot.selectedValue.toFixed(4)} · Cross-correlation peak delay: ${exp3Snapshot.xcorrPeakLag} samples (${exp3Snapshot.xcorrPeakDelayMs.toFixed(2)} ms, r = ${exp3Snapshot.xcorrPeakVal.toFixed(3)}).`
      : 'Open Experiment 3 to inspect audio autocorrelation and cross-correlation delay estimation.'
  }</p>

  <h2>Experiment 4 — Power Spectral Density (Welch)</h2>
  <table>
    <tr><th>Peak Rank</th><th class="num">Frequency (Hz)</th><th class="num">PSD (dB/Hz)</th></tr>
    ${topPeaks.map((p, i) => `<tr><td>#${i + 1}</td><td class="num">${p.frequencyHz.toFixed(1)} Hz</td><td class="num">${p.psdDb.toFixed(2)} dB/Hz</td></tr>`).join('')}
  </table>
  ${
    exp4Snapshot
      ? `<p class="callout">Last Exp 4 configuration: ${exp4Snapshot.sourceLabel} · Window: ${exp4Snapshot.windowType} · Segment: ${exp4Snapshot.segmentLength} · Overlap: ${exp4Snapshot.overlapPct}% · Integrated Power: ${exp4Snapshot.avgPower.toExponential(3)}</p>`
      : ''
  }

  <h2>Experiment 5 — Noise Reduction &amp; Filtering (${sourceTag})</h2>
  <table>
    <tr><th>Noise Type</th><td>${noiseConfig.type} (seed ${noiseConfig.seed})</td><th>Filter Applied</th><td>${filterValidation.label}</td></tr>
    <tr><th>SNR Before</th><td class="num">${comparisonMetrics.snrBeforeDb.toFixed(2)} dB</td><th>SNR After</th><td class="num">${comparisonMetrics.snrAfterDb.toFixed(2)} dB</td></tr>
    <tr><th>SNR Gain (ΔSNR)</th><td class="num">${comparisonMetrics.snrGainDb >= 0 ? '+' : ''}${comparisonMetrics.snrGainDb.toFixed(2)} dB</td><th>Correlation w/ Clean</th><td class="num">${comparisonMetrics.correlationWithClean.toFixed(4)}</td></tr>
    <tr><th>RMSE Noisy</th><td class="num">${comparisonMetrics.rmseNoisy.toFixed(5)}</td><th>RMSE Filtered</th><td class="num">${comparisonMetrics.rmseFiltered.toFixed(5)}</td></tr>
  </table>
  <div class="callout"><strong>Engineering Interpretation:</strong> ${comparisonMetrics.assessment}</div>
</body>
</html>`;
    const base = recording.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'dsp_lab';
    downloadTextFile(`${base}_chapter9_report.html`, html, 'text/html;charset=utf-8');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 max-w-3xl">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Results and Analysis · Automated Experiment Summary
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Chapter 9 Engineering Report &amp; Live Summary
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Consolidates live measurements from <strong className="text-slate-900 dark:text-slate-100">{recording.name}</strong> ({sourceTag}) alongside generated test signals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={generateHtmlReport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-sky-600 hover:bg-sky-700 text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download HTML Report
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricTile label="Signal Source" value={recording.sourceType === 'uploaded' ? 'Uploaded' : 'Demo'} sublabel={`${fs.toLocaleString()} Hz`} />
        <MetricTile label="Audio RMS" value={audioStats.rms.toFixed(4)} sublabel={`Power ${audioStats.power.toFixed(4)}`} />
        <MetricTile label="Top PSD Peak" value={topPeaks[0] ? topPeaks[0].frequencyHz.toFixed(0) : '—'} unit="Hz" />
        <MetricTile label="SNR Before" value={comparisonMetrics.snrBeforeDb.toFixed(2)} unit="dB" />
        <MetricTile
          label="SNR After"
          value={comparisonMetrics.snrAfterDb.toFixed(2)}
          unit="dB"
          tone={comparisonMetrics.snrGainDb > 0 ? 'positive' : 'warning'}
        />
        <MetricTile
          label="Clean Similarity"
          value={comparisonMetrics.correlationWithClean.toFixed(3)}
          tone={comparisonMetrics.overFilteredWarning ? 'warning' : 'positive'}
        />
      </div>

      {/* Experiment-by-Experiment Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Experiment 1 — Random Signal Generation
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('exp1')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Open <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Data source: Generated synthetic test signal
          </p>
          {exp1Snapshot ? (
            <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1">
              <div><span className="block font-sans text-[11px] text-slate-500">Distribution</span>{exp1Snapshot.distribution} (N={exp1Snapshot.n})</div>
              <div><span className="block font-sans text-[11px] text-slate-500">Realization 1</span>μ={exp1Snapshot.r1Mean.toFixed(3)}, σ²={exp1Snapshot.r1Var.toFixed(3)}</div>
              <div><span className="block font-sans text-[11px] text-slate-500">Realization 2</span>μ={exp1Snapshot.r2Mean.toFixed(3)}, σ²={exp1Snapshot.r2Var.toFixed(3)}</div>
            </div>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Audio noise injection currently uses reproducible seed <span className="font-mono font-semibold">{noiseConfig.seed}</span> ({noiseConfig.type}). Open Experiment 1 to run dual-realization comparisons.
            </p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Experiment 2 — Distributions &amp; Statistics
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('exp2')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Open <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Data source: {sourceTag}
          </p>
          <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1">
            <div><span className="block font-sans text-[11px] text-slate-500">Mean / Var</span>{audioStats.mean.toFixed(4)} / {audioStats.variance.toFixed(4)}</div>
            <div><span className="block font-sans text-[11px] text-slate-500">Min / Max</span>{audioStats.min.toFixed(3)} / {audioStats.max.toFixed(3)}</div>
            <div><span className="block font-sans text-[11px] text-slate-500">RMS / Power</span>{audioStats.rms.toFixed(4)} / {audioStats.power.toFixed(4)}</div>
          </div>
          {exp2Snapshot && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Last Exp 2 inspection: {exp2Snapshot.sourceLabel} (N={exp2Snapshot.n.toLocaleString()}).
            </p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Experiment 3 — Autocorrelation &amp; Delay
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('exp3')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Open <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Data source: {exp3Snapshot ? exp3Snapshot.sourceLabel : sourceTag}
          </p>
          {exp3Snapshot ? (
            <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              {exp3Snapshot.normMode} R[{exp3Snapshot.selectedLag}] = {exp3Snapshot.selectedValue.toFixed(4)} ·
              Xcorr peak delay: {exp3Snapshot.xcorrPeakLag} samples ({exp3Snapshot.xcorrPeakDelayMs.toFixed(2)} ms)
            </p>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Visit Experiment 3 to inspect autocorrelation estimators and estimate real time delays via cross-correlation.
            </p>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Experiment 4 — Power Spectral Density
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('exp4')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Open <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Data source: {sourceTag} (Welch PSD, NFFT 512)
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200">
            {topPeaks.map((p, i) => (
              <span key={i}>
                #{i + 1}: {p.frequencyHz.toFixed(0)} Hz ({p.psdDb.toFixed(1)} dB)
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* Experiment 5 Detailed Outcome Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Experiment 5 — Noise Reduction &amp; Reconstruction Summary
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {sourceTag} · Added noise: {noiseConfig.type} · Filter: {filterValidation.label}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('exp5')}
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
          >
            Adjust filter <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-2.5 font-medium">Signal Stage</th>
                <th className="px-5 py-2.5 font-medium text-right">Mean</th>
                <th className="px-5 py-2.5 font-medium text-right">Unbiased Var</th>
                <th className="px-5 py-2.5 font-medium text-right">RMS</th>
                <th className="px-5 py-2.5 font-medium text-right">Power</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              <tr>
                <td className="px-5 py-2.5 font-sans font-medium">Original s[n]</td>
                <td className="px-5 py-2.5 text-right">{audioStats.mean.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{audioStats.variance.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{audioStats.rms.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{audioStats.power.toFixed(5)}</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 font-sans font-medium">Noisy r[n] = s[n] + w[n]</td>
                <td className="px-5 py-2.5 text-right">{noisyStats.mean.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{noisyStats.variance.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{noisyStats.rms.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{noisyStats.power.toFixed(5)}</td>
              </tr>
              <tr>
                <td className="px-5 py-2.5 font-sans font-medium">Filtered ŷ[n]</td>
                <td className="px-5 py-2.5 text-right">{filtStats.mean.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{filtStats.variance.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{filtStats.rms.toFixed(5)}</td>
                <td className="px-5 py-2.5 text-right">{filtStats.power.toFixed(5)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <strong className="font-semibold">Engineering interpretation: </strong>
          {comparisonMetrics.assessment}
        </div>
      </section>
    </div>
  );
};
