import React, { useMemo } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { useAudioLab } from '../context/AudioLabContext';
import {
  AudioFilterType,
  NoisePresetType,
  buildSignalStatsCsv,
  buildSpectrumCsv,
  buildFilterSOS,
  computeSpectrogram,
  sosMagSquaredResponse,
} from '../dsp/audioMath';
import { computeStats, welchPSD } from '../dsp/math';
import { downloadTextFile, downloadWavFile } from '../audio/audioEngine';
import { MetricTile, SliderControl } from '../components/LabUI';
import { SignalChart } from '../components/SignalChart';
import { SpectrogramCanvas } from '../components/SpectrogramCanvas';
import { WaveformWorkbenchChart } from '../components/WaveformWorkbenchChart';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
import { TeachingSection } from '../components/TeachingSection';
import { SIGNAL_COLORS } from '../components/signalColors';

export const RealWorldAudioLab: React.FC = () => {
  const {
    recording,
    activeSamples,
    selection,
    setSelection,
    noiseConfig,
    updateNoiseConfig,
    filterConfig,
    updateFilterConfig,
    mixedAudio,
    filteredAudio,
    filterValidation,
    comparisonMetrics,
    playingTrack,
    playbackTimeSec,
    loadDemo,
  } = useAudioLab();

  const fs = recording.sampleRate;
  const nyquist = fs / 2;

  // Limit spectrogram analysis window to reasonable display slice (up to 12s) for silky responsiveness
  const analysisSliceEnd = Math.min(activeSamples.length, Math.floor(fs * 12));
  const cleanSlice = useMemo(() => activeSamples.subarray(0, analysisSliceEnd), [activeSamples, analysisSliceEnd]);
  const noisySlice = useMemo(() => mixedAudio.noisy.subarray(0, analysisSliceEnd), [mixedAudio.noisy, analysisSliceEnd]);
  const filtSlice = useMemo(() => filteredAudio.subarray(0, analysisSliceEnd), [filteredAudio, analysisSliceEnd]);
  const maxSpecHz = Math.min(nyquist, fs > 18000 ? 8000 : nyquist);

  const specOrig = useMemo(
    () => computeSpectrogram(cleanSlice, fs, 512, 0.65, 'hann', 140),
    [cleanSlice, fs]
  );
  const specNoisy = useMemo(
    () => computeSpectrogram(noisySlice, fs, 512, 0.65, 'hann', 140),
    [noisySlice, fs]
  );
  const specFiltered = useMemo(
    () => computeSpectrogram(filtSlice, fs, 512, 0.65, 'hann', 140),
    [filtSlice, fs]
  );

  // Welch PSDs on consistent frequency axis (sample up to 32k samples for fast accurate estimates)
  const psdCap = Math.min(activeSamples.length, 32768);
  const psdOrig = useMemo(
    () => welchPSD(Array.from(activeSamples.subarray(0, psdCap)), fs, 512, 0.5, 'hann'),
    [activeSamples, psdCap, fs]
  );
  const psdNoisy = useMemo(
    () => welchPSD(Array.from(mixedAudio.noisy.subarray(0, psdCap)), fs, 512, 0.5, 'hann'),
    [mixedAudio.noisy, psdCap, fs]
  );
  const psdFiltered = useMemo(
    () => welchPSD(Array.from(filteredAudio.subarray(0, psdCap)), fs, 512, 0.5, 'hann'),
    [filteredAudio, psdCap, fs]
  );

  const filterMagDb = useMemo(() => {
    if (!filterValidation.valid) return [];
    const sos = buildFilterSOS(filterConfig, fs);
    return sosMagSquaredResponse(sos, psdOrig.frequencies, fs, filterConfig.zeroPhase).map((m) =>
      Math.max(-60, 10 * Math.log10(Math.max(1e-8, m)))
    );
  }, [filterConfig, filterValidation.valid, fs, psdOrig.frequencies]);

  const origStats = useMemo(() => computeStats(Array.from(activeSamples.subarray(0, psdCap))), [activeSamples, psdCap]);
  const noiseStats = useMemo(() => computeStats(Array.from(mixedAudio.noise.subarray(0, psdCap))), [mixedAudio.noise, psdCap]);
  const noisyStats = useMemo(() => computeStats(Array.from(mixedAudio.noisy.subarray(0, psdCap))), [mixedAudio.noisy, psdCap]);
  const filtStats = useMemo(() => computeStats(Array.from(filteredAudio.subarray(0, psdCap))), [filteredAudio, psdCap]);

  const baseName = recording.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'audio';

  const handleDownloadStatsCsv = (which: 'original' | 'processed') => {
    const rows =
      which === 'original'
        ? [
            {
              name: `${recording.name} (Original)`,
              source: recording.sourceType === 'uploaded' ? 'uploaded' : 'demo',
              sampleRate: fs,
              numSamples: activeSamples.length,
              signal: activeSamples,
            },
            {
              name: `Artificial Noise (${noiseConfig.type})`,
              source: 'generated',
              sampleRate: fs,
              numSamples: mixedAudio.noise.length,
              signal: mixedAudio.noise,
            },
          ]
        : [
            {
              name: `${recording.name} (Original)`,
              source: recording.sourceType === 'uploaded' ? 'uploaded' : 'demo',
              sampleRate: fs,
              numSamples: activeSamples.length,
              signal: activeSamples,
            },
            {
              name: `${recording.name} (Noisy)`,
              source: 'mixed',
              sampleRate: fs,
              numSamples: mixedAudio.noisy.length,
              signal: mixedAudio.noisy,
            },
            {
              name: `${recording.name} (Filtered: ${filterValidation.label})`,
              source: 'filtered',
              sampleRate: fs,
              numSamples: filteredAudio.length,
              signal: filteredAudio,
            },
          ];
    const csv = buildSignalStatsCsv(rows);
    downloadTextFile(`${baseName}_${which}_stats.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleDownloadSpectrumCsv = () => {
    const csv = buildSpectrumCsv(psdOrig, psdNoisy, psdFiltered);
    downloadTextFile(`${baseName}_psd_comparison.csv`, csv, 'text/csv;charset=utf-8');
  };

  const noiseTypes: { id: NoisePresetType; label: string }[] = [
    { id: 'gaussian', label: 'Gaussian' },
    { id: 'uniform', label: 'Uniform' },
    { id: 'correlated', label: 'AR(1)' },
    { id: 'sinusoid', label: 'Sinusoid' },
    { id: 'combined', label: 'Combined' },
  ];

  const filterTypes: { id: AudioFilterType; label: string }[] = [
    { id: 'lowpass', label: 'Low-Pass' },
    { id: 'highpass', label: 'High-Pass' },
    { id: 'bandpass', label: 'Band-Pass' },
    { id: 'notch', label: 'Notch' },
  ];

  const clampedOrigDb = psdOrig.psdDb.map((v) => Math.max(-85, v));
  const clampedNoisyDb = psdNoisy.psdDb.map((v) => Math.max(-85, v));
  const clampedFiltDb = psdFiltered.psdDb.map((v) => Math.max(-85, v));

  return (
    <div className="space-y-6">
      {/* Header + Demo Presets */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 max-w-3xl">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Experiment 5 · Real-World Audio Noise Analysis &amp; Reduction
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Noise Injection, Digital Filtering &amp; Export Pipeline
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Active recording: <span className="font-semibold text-slate-900 dark:text-slate-100">{recording.name}</span>
            {' · '}
            {fs.toLocaleString()} Hz (Nyquist {nyquist.toLocaleString()} Hz)
            {' · '}
            {recording.sourceType === 'uploaded' ? 'Uploaded recording' : 'Built-in test signal'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              loadDemo('speech');
              updateNoiseConfig({ type: 'gaussian', intensity: 0.08, seed: 42 });
              updateFilterConfig({ type: 'lowpass', cutoffHz: 2600, order: 4, zeroPhase: true });
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            Demo A: Speech + Hiss
          </button>
          <button
            type="button"
            onClick={() => {
              loadDemo('hum-test');
              updateNoiseConfig({ type: 'sinusoid', sinFreqHz: 400, sinAmplitude: 0.22 });
              updateFilterConfig({ type: 'notch', notchHz: 400, notchQ: 18, zeroPhase: true });
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            Demo B: 400 Hz Hum Notch
          </button>
        </div>
      </div>

      {/* Main Two-Column Control Deck + Live Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Control Panel: Steps B & D */}
        <aside className="xl:col-span-4 space-y-4">
          {/* Step B: Noise Configuration */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Step B. Introduce Artificial Noise
              </h2>
              <button
                type="button"
                onClick={() => updateNoiseConfig({ seed: Math.floor(Math.random() * 9999) + 1 })}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                Seed {noiseConfig.seed}
              </button>
            </div>

            <div className="space-y-1 p-1 rounded-md bg-slate-100 dark:bg-slate-800/80">
              <div className="grid grid-cols-3 gap-1">
                {noiseTypes.slice(0, 3).map((nt) => (
                  <button
                    key={nt.id}
                    type="button"
                    onClick={() => updateNoiseConfig({ type: nt.id })}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                      noiseConfig.type === nt.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {nt.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1">
                {noiseTypes.slice(3).map((nt) => (
                  <button
                    key={nt.id}
                    type="button"
                    onClick={() => updateNoiseConfig({ type: nt.id })}
                    className={`px-2 py-1.5 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                      noiseConfig.type === nt.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {nt.label}
                  </button>
                ))}
              </div>
            </div>

            {noiseConfig.type !== 'sinusoid' && (
              <SliderControl
                id="noise-intensity"
                label="Noise Intensity (RMS)"
                value={noiseConfig.intensity}
                min={0}
                max={0.4}
                step={0.005}
                format={(v) => v.toFixed(3)}
                onChange={(v) => updateNoiseConfig({ intensity: v })}
              />
            )}

            {(noiseConfig.type === 'correlated' || (noiseConfig.type === 'combined' && noiseConfig.includeCorrelatedInCombo)) && (
              <SliderControl
                id="noise-ar-coeff"
                label="AR(1) Correlation (a)"
                value={noiseConfig.arCoeff}
                min={-0.92}
                max={0.92}
                step={0.02}
                format={(v) => v.toFixed(2)}
                onChange={(v) => updateNoiseConfig({ arCoeff: v })}
                helper="Positive a concentrates noise power at low frequencies."
              />
            )}

            {(noiseConfig.type === 'sinusoid' || (noiseConfig.type === 'combined' && noiseConfig.includeHumInCombo)) && (
              <div className="space-y-3 pt-1">
                <SliderControl
                  id="noise-sin-freq"
                  label="Interference Frequency"
                  value={Math.min(nyquist - 20, noiseConfig.sinFreqHz)}
                  min={50}
                  max={Math.min(4000, Math.floor(nyquist - 20))}
                  step={10}
                  unit="Hz"
                  onChange={(v) => updateNoiseConfig({ sinFreqHz: v })}
                />
                <SliderControl
                  id="noise-sin-amp"
                  label="Interference Amplitude"
                  value={noiseConfig.sinAmplitude}
                  min={0}
                  max={0.5}
                  step={0.01}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => updateNoiseConfig({ sinAmplitude: v })}
                />
              </div>
            )}

            {noiseConfig.type === 'combined' && (
              <div className="flex flex-wrap gap-3 text-xs text-slate-700 dark:text-slate-300 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noiseConfig.includeWhiteInCombo}
                    onChange={(e) => updateNoiseConfig({ includeWhiteInCombo: e.target.checked })}
                  />
                  White hiss
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noiseConfig.includeCorrelatedInCombo}
                    onChange={(e) => updateNoiseConfig({ includeCorrelatedInCombo: e.target.checked })}
                  />
                  AR(1) rumble
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noiseConfig.includeHumInCombo}
                    onChange={(e) => updateNoiseConfig({ includeHumInCombo: e.target.checked })}
                  />
                  Sinusoidal hum
                </label>
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
              <strong className="text-slate-700 dark:text-slate-300">Note:</strong> Artificial noise w[n] is known exactly for SNR math; any background noise already in an uploaded microphone recording is unknown.
            </p>
          </div>

          {/* Step D: Digital Filter Configuration */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Step D. Apply Digital Filter
            </h2>

            <div className="grid grid-cols-4 gap-1 p-1 rounded-md bg-slate-100 dark:bg-slate-800/80">
              {filterTypes.map((ft) => (
                <button
                  key={ft.id}
                  type="button"
                  onClick={() => updateFilterConfig({ type: ft.id })}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    filterConfig.type === ft.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {ft.label}
                </button>
              ))}
            </div>

            {(filterConfig.type === 'lowpass' || filterConfig.type === 'highpass') && (
              <>
                <SliderControl
                  id="filter-cutoff"
                  label="Cutoff Frequency (f_c)"
                  value={Math.min(Math.floor(nyquist * 0.95), filterConfig.cutoffHz)}
                  min={50}
                  max={Math.floor(nyquist * 0.95)}
                  step={25}
                  unit="Hz"
                  onChange={(v) => updateFilterConfig({ cutoffHz: v })}
                  helper={`Must stay strictly below Nyquist (${nyquist.toFixed(0)} Hz).`}
                />
                <SliderControl
                  id="filter-order"
                  label="Butterworth Order"
                  value={filterConfig.order}
                  min={1}
                  max={8}
                  step={1}
                  onChange={(v) => updateFilterConfig({ order: v })}
                />
              </>
            )}

            {filterConfig.type === 'bandpass' && (
              <>
                <SliderControl
                  id="filter-low"
                  label="Lower Cutoff (f_low)"
                  value={filterConfig.lowCutoffHz}
                  min={40}
                  max={Math.floor(nyquist * 0.8)}
                  step={20}
                  unit="Hz"
                  onChange={(v) => updateFilterConfig({ lowCutoffHz: v })}
                />
                <SliderControl
                  id="filter-high"
                  label="Upper Cutoff (f_high)"
                  value={filterConfig.highCutoffHz}
                  min={100}
                  max={Math.floor(nyquist * 0.95)}
                  step={25}
                  unit="Hz"
                  onChange={(v) => updateFilterConfig({ highCutoffHz: v })}
                />
                <SliderControl
                  id="filter-bp-order"
                  label="Band-Pass Order"
                  value={filterConfig.order}
                  min={2}
                  max={8}
                  step={2}
                  onChange={(v) => updateFilterConfig({ order: v })}
                />
              </>
            )}

            {filterConfig.type === 'notch' && (
              <>
                <SliderControl
                  id="filter-notch-hz"
                  label="Notch Center (f₀)"
                  value={Math.min(Math.floor(nyquist * 0.95), filterConfig.notchHz)}
                  min={40}
                  max={Math.floor(nyquist * 0.95)}
                  step={5}
                  unit="Hz"
                  onChange={(v) => updateFilterConfig({ notchHz: v })}
                />
                <SliderControl
                  id="filter-notch-q"
                  label="Quality Factor (Q)"
                  value={filterConfig.notchQ}
                  min={1}
                  max={40}
                  step={1}
                  onChange={(v) => updateFilterConfig({ notchQ: v })}
                  helper="Higher Q yields a narrower rejection band."
                />
              </>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={filterConfig.zeroPhase}
                onChange={(e) => updateFilterConfig({ zeroPhase: e.target.checked })}
              />
              Zero-phase filtering (forward-backward SOS, matches filtfilt)
            </label>

            {!filterValidation.valid && (
              <div role="alert" className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{filterValidation.error}</span>
              </div>
            )}
            {filterValidation.valid && filterValidation.warning && (
              <div className="rounded-md border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                {filterValidation.warning}
              </div>
            )}
          </div>

          {/* Step F: Download Processed Audio & CSV Data */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Step F. Download Audio &amp; Analysis
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => downloadWavFile(`${baseName}_filtered.wav`, filteredAudio, fs)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Filtered WAV
              </button>
              <button
                type="button"
                onClick={() => downloadWavFile(`${baseName}_noisy.wav`, mixedAudio.noisy, fs)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Noisy WAV
              </button>
              <button
                type="button"
                onClick={() => handleDownloadStatsCsv('original')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                Original CSV
              </button>
              <button
                type="button"
                onClick={() => handleDownloadStatsCsv('processed')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                Processed CSV
              </button>
            </div>
            <button
              type="button"
              onClick={handleDownloadSpectrumCsv}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Export PSD Curve Comparison (CSV)
            </button>
          </div>
        </aside>

        {/* Right Stage: Synchronized Playback, Metrics, Waveforms, Spectrograms, PSD */}
        <div className="xl:col-span-8 space-y-5">
          {/* Synchronized A/B/C Playback */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <AudioPlayerCard track="original" samples={activeSamples} compact />
            <AudioPlayerCard track="noisy" samples={mixedAudio.noisy} compact />
            <AudioPlayerCard track="filtered" samples={filteredAudio} compact />
          </div>

          {/* Honest Quantitative Evaluation Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <MetricTile
              label="SNR Before"
              value={comparisonMetrics.snrBeforeDb.toFixed(2)}
              unit="dB"
              sublabel="Ref: clean s[n]"
            />
            <MetricTile
              label="SNR After"
              value={comparisonMetrics.snrAfterDb.toFixed(2)}
              unit="dB"
              tone={comparisonMetrics.snrAfterDb > comparisonMetrics.snrBeforeDb ? 'positive' : 'warning'}
            />
            <MetricTile
              label="SNR Gain"
              value={`${comparisonMetrics.snrGainDb >= 0 ? '+' : ''}${comparisonMetrics.snrGainDb.toFixed(2)}`}
              unit="dB"
              tone={comparisonMetrics.snrGainDb > 0.5 && !comparisonMetrics.overFilteredWarning ? 'positive' : 'warning'}
            />
            <MetricTile
              label="Similarity (r)"
              value={comparisonMetrics.correlationWithClean.toFixed(3)}
              sublabel={`RMSE ${comparisonMetrics.rmseFiltered.toFixed(4)}`}
              tone={comparisonMetrics.correlationWithClean > 0.85 ? 'positive' : 'warning'}
            />
            <MetricTile
              label="Noise Power"
              value={mixedAudio.noisePower.toExponential(2)}
              sublabel="Added w[n]"
            />
          </div>

          {/* Engineering Honesty Assessment */}
          <div
            className={`rounded-lg border px-4 py-2.5 text-xs leading-relaxed ${
              comparisonMetrics.overFilteredWarning
                ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300'
            }`}
          >
            <strong className="font-semibold">Evaluation: </strong>
            {comparisonMetrics.assessment}
          </div>

          {/* Synchronized Waveforms */}
          <WaveformWorkbenchChart
            title="Synchronized Waveform Comparison — Original, Noisy & Filtered"
            sampleRate={fs}
            series={[
              { label: 'Noisy r[n]', samples: mixedAudio.noisy, color: SIGNAL_COLORS.received, opacity: 0.48 },
              { label: 'Original s[n]', samples: activeSamples, color: SIGNAL_COLORS.original, opacity: 0.78 },
              { label: 'Filtered ŷ[n]', samples: filteredAudio, color: SIGNAL_COLORS.filtered, opacity: 0.95 },
            ]}
            selection={selection}
            onSelectionChange={setSelection}
            playbackTimeSec={playingTrack ? playbackTimeSec : null}
            height={220}
            testId="exp5-waveform"
          />

          {/* Three Synchronized STFT Spectrograms */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SpectrogramCanvas
              title="Original Spectrogram"
              subtitle="Clean reference s[n]"
              spectrogram={specOrig}
              maxDisplayHz={maxSpecHz}
              height={195}
              testId="spec-original"
            />
            <SpectrogramCanvas
              title="Noisy Spectrogram"
              subtitle={`r[n] = s[n] + w[n] (${noiseConfig.type})`}
              spectrogram={specNoisy}
              maxDisplayHz={maxSpecHz}
              height={195}
              testId="spec-noisy"
            />
            <SpectrogramCanvas
              title="Filtered Spectrogram"
              subtitle={filterValidation.label}
              spectrogram={specFiltered}
              maxDisplayHz={maxSpecHz}
              height={195}
              testId="spec-filtered"
            />
          </div>

          {/* PSD Comparison + Filter Magnitude Response */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalChart
              title="PSD Before vs. After Filtering (Welch)"
              subtitle="One-sided spectral density on a shared Hz axis"
              xLabel="Frequency (Hz)"
              yLabel="PSD (dB/Hz)"
              xUnit="Hz"
              yUnit="dB/Hz"
              yDomain={[-85, Math.max(-10, Math.ceil(Math.max(...clampedNoisyDb) + 5))]}
              series={[
                { id: 'orig', label: 'Original', x: psdOrig.frequencies, y: clampedOrigDb, color: SIGNAL_COLORS.original, strokeWidth: 1.5 },
                { id: 'noisy', label: 'Noisy', x: psdNoisy.frequencies, y: clampedNoisyDb, color: SIGNAL_COLORS.received, strokeWidth: 1.4, opacity: 0.8 },
                { id: 'filt', label: 'Filtered', x: psdFiltered.frequencies, y: clampedFiltDb, color: SIGNAL_COLORS.filtered, strokeWidth: 1.9 },
              ]}
              height={240}
              testId="exp5-psd"
            />

            <SignalChart
              title="Digital Filter Magnitude Response |H(f)|²"
              subtitle={filterValidation.label}
              xLabel="Frequency (Hz)"
              yLabel="Gain (dB)"
              xUnit="Hz"
              yUnit="dB"
              yDomain={[-60, 5]}
              series={
                filterMagDb.length > 0
                  ? [
                      {
                        id: 'mag',
                        label: filterConfig.zeroPhase ? '|H(f)|² (zero-phase)' : '|H(f)|',
                        x: psdOrig.frequencies,
                        y: filterMagDb,
                        color: SIGNAL_COLORS.correlation,
                        type: 'area',
                        strokeWidth: 2,
                      },
                    ]
                  : []
              }
              height={240}
            />
          </div>

          {/* Statistical Comparison Table */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Signal Statistics Summary (First {psdCap.toLocaleString()} samples)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2 font-medium">Signal</th>
                    <th className="px-4 py-2 font-medium text-right">Mean</th>
                    <th className="px-4 py-2 font-medium text-right">Variance</th>
                    <th className="px-4 py-2 font-medium text-right">Std Dev</th>
                    <th className="px-4 py-2 font-medium text-right">RMS</th>
                    <th className="px-4 py-2 font-medium text-right">Power</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {[
                    { name: 'Original s[n]', s: origStats },
                    { name: 'Added noise w[n]', s: noiseStats },
                    { name: 'Noisy r[n]', s: noisyStats },
                    { name: 'Filtered ŷ[n]', s: filtStats },
                  ].map((r) => (
                    <tr key={r.name}>
                      <td className="px-4 py-2 font-sans font-medium text-slate-900 dark:text-slate-100">
                        {r.name}
                      </td>
                      <td className="px-4 py-2 text-right">{r.s.mean.toFixed(5)}</td>
                      <td className="px-4 py-2 text-right">{r.s.variance.toFixed(5)}</td>
                      <td className="px-4 py-2 text-right">{r.s.stdDev.toFixed(5)}</td>
                      <td className="px-4 py-2 text-right">{r.s.rms.toFixed(5)}</td>
                      <td className="px-4 py-2 text-right">{r.s.power.toFixed(5)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* 7-Point Teaching Section */}
      <TeachingSection
        testing="How additive random noise or sinusoidal interference alters an audio recording and how digital filtering trades noise suppression against signal preservation."
        concept="Additive Noise Model, Welch PSD, Spectrogram Analysis, Stable IIR Filtering, and SNR Evaluation"
        equation="r[n] = s[n] + w[n]   |   SNR = 10 log₁₀(P_signal / P_noise)   |   ŷ[n] = H(z) r[n]"
        graphRepresents="Synchronized time-domain waveforms, short-time Fourier spectrograms (time × frequency × dB), Welch PSD before/after filtering, and exact filter magnitude response."
        expectedObservation="Adding white noise raises the entire PSD floor uniformly; sinusoidal hum creates a sharp vertical PSD spike. A matched filter lowers the noise floor in its stopband while keeping passband audio energy intact."
        actualInterpretation={comparisonMetrics.assessment}
        application="Hands-free speech enhancement, hearing aids, broadcast hum removal (50/60 Hz notch), and sonar/communications front-end conditioning."
      />
    </div>
  );
};
