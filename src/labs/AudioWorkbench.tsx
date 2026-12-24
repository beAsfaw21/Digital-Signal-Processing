import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, AudioWaveform, FileAudio, ShieldCheck, Upload } from 'lucide-react';
import { useAudioLab } from '../context/AudioLabContext';
import { DemoAudioId, ChannelMode } from '../dsp/audioMath';
import { computeStats } from '../dsp/math';
import { MetricTile } from '../components/LabUI';
import { WaveformWorkbenchChart } from '../components/WaveformWorkbenchChart';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
import { SIGNAL_COLORS } from '../components/signalColors';

export type LabNavTarget = 'workbench' | 'exp1' | 'exp2' | 'exp3' | 'exp4' | 'exp5' | 'results';

export const AudioWorkbench: React.FC<{
  onNavigate: (target: LabNavTarget) => void;
}> = ({ onNavigate }) => {
  const {
    recording,
    channelMode,
    setChannelMode,
    selection,
    setSelection,
    activeSamples,
    mixedAudio,
    filteredAudio,
    comparisonMetrics,
    playingTrack,
    playbackTimeSec,
    uploadStatus,
    loadDemo,
    uploadAudioFile,
    updateNoiseConfig,
    updateFilterConfig,
  } = useAudioLab();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [overlayMode, setOverlayMode] = useState<'original' | 'noisy' | 'filtered' | 'all'>('original');

  const stats = useMemo(() => {
    const start = Math.max(0, Math.floor(selection[0] * recording.sampleRate));
    const end = Math.max(start + 1, Math.min(activeSamples.length, Math.floor(selection[1] * recording.sampleRate)));
    return computeStats(Array.from(activeSamples.subarray(start, end)));
  }, [activeSamples, selection, recording.sampleRate]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await uploadAudioFile(files[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void handleFiles(e.dataTransfer.files);
  };

  const waveformSeries = useMemo(() => {
    if (overlayMode === 'noisy') {
      return [
        { label: 'Original s[n]', samples: activeSamples, color: SIGNAL_COLORS.original, opacity: 0.75 },
        { label: 'Noisy r[n]', samples: mixedAudio.noisy, color: SIGNAL_COLORS.received, opacity: 0.85 },
      ];
    }
    if (overlayMode === 'filtered') {
      return [
        { label: 'Original s[n]', samples: activeSamples, color: SIGNAL_COLORS.original, opacity: 0.65 },
        { label: 'Filtered ŷ[n]', samples: filteredAudio, color: SIGNAL_COLORS.filtered, opacity: 0.95 },
      ];
    }
    if (overlayMode === 'all') {
      return [
        { label: 'Noisy r[n]', samples: mixedAudio.noisy, color: SIGNAL_COLORS.received, opacity: 0.5 },
        { label: 'Original s[n]', samples: activeSamples, color: SIGNAL_COLORS.original, opacity: 0.8 },
        { label: 'Filtered ŷ[n]', samples: filteredAudio, color: SIGNAL_COLORS.filtered, opacity: 0.95 },
      ];
    }
    return [{ label: 'Original s[n]', samples: activeSamples, color: SIGNAL_COLORS.original, opacity: 0.95 }];
  }, [overlayMode, activeSamples, mixedAudio.noisy, filteredAudio]);

  const demos: { id: DemoAudioId; label: string; detail: string }[] = [
    { id: 'speech', label: 'Speech Formants', detail: 'Voiced syllables · 16 kHz' },
    { id: 'music', label: 'Stereo Arpeggio', detail: '2-channel music · 16 kHz' },
    { id: 'periodic', label: 'Periodic Pulse', detail: '400 ms repeat · 16 kHz' },
    { id: 'hum-test', label: 'Harmonic Tone', detail: 'Clean notch test · 16 kHz' },
  ];

  const practicalDemos = [
    {
      id: 'demo-a',
      title: 'Demo A: Speech Noise Reduction',
      desc: 'Load speech, add Gaussian hiss, and apply a Butterworth low-pass filter.',
      action: () => {
        loadDemo('speech');
        updateNoiseConfig({ type: 'gaussian', intensity: 0.08, seed: 42 });
        updateFilterConfig({ type: 'lowpass', cutoffHz: 2600, order: 4, zeroPhase: true });
        onNavigate('exp5');
      },
    },
    {
      id: 'demo-b',
      title: 'Demo B: Electrical Interference',
      desc: 'Inject a 400 Hz sinusoidal tone, inspect its PSD spike, and remove it with a notch filter.',
      action: () => {
        loadDemo('hum-test');
        updateNoiseConfig({ type: 'sinusoid', sinFreqHz: 400, sinAmplitude: 0.22 });
        updateFilterConfig({ type: 'notch', notchHz: 400, notchQ: 18, zeroPhase: true });
        onNavigate('exp5');
      },
    },
    {
      id: 'demo-c',
      title: 'Demo C: Periodic Audio Detection',
      desc: 'Inspect autocorrelation peaks to uncover the 400 ms repeating burst interval.',
      action: () => {
        loadDemo('periodic');
        onNavigate('exp3');
      },
    },
    {
      id: 'demo-d',
      title: 'Demo D: Delay Estimation',
      desc: 'Measure exact relative time delay (samples & ms) via cross-correlation.',
      action: () => {
        loadDemo('periodic');
        onNavigate('exp3');
      },
    },
    {
      id: 'demo-e',
      title: 'Demo E: White vs. Correlated Noise',
      desc: 'Compare flat white-noise PSD against low-pass AR(1) colored noise.',
      action: () => {
        onNavigate('exp4');
      },
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 max-w-3xl">
          <p className="text-xs font-medium text-sky-700 dark:text-sky-400">
            Audio Workbench · Chapter 9 Random Signals &amp; Audio Processing
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Upload, Inspect, Corrupt &amp; Denoise Real Audio
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Every experiment operates directly on the decoded floating-point audio samples below.
            Start with a built-in test recording or drop your own WAV, MP3, OGG, M4A, or FLAC file.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('exp5')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Open Noise Reduction Lab
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Upload Dropzone + Demo Switcher Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`lg:col-span-7 rounded-lg border-2 border-dashed p-5 flex flex-col justify-between gap-4 transition-colors ${
            isDragging
              ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827]'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 shrink-0">
                <Upload className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Drag &amp; drop an audio file or browse
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Supports WAV, MP3, OGG, M4A, FLAC, and WebM (mono or stereo, up to 3 minutes).
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <input
                ref={fileInputRef}
                id="audio-upload-input"
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.webm"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadStatus.loading}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-sky-600 text-white hover:bg-slate-800 dark:hover:bg-sky-500 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileAudio className="w-3.5 h-3.5" aria-hidden="true" />
                {uploadStatus.loading ? 'Decoding…' : 'Choose Audio File'}
              </button>
            </div>
          </div>

          {/* Active File Metadata (clean unboxed typographic row) */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {recording.name}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>{recording.sourceType === 'uploaded' ? 'Uploaded recording' : 'Built-in test signal'}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Processed locally
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>{recording.duration.toFixed(2)} s</span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span>{recording.sampleRate.toLocaleString()} Hz</span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span>{recording.numSamples.toLocaleString()} samples</span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span>{recording.numChannels === 2 ? 'Stereo (2 ch)' : 'Mono (1 ch)'}</span>
            </div>

            {recording.numChannels === 2 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-slate-600 dark:text-slate-400">Analyze channel:</span>
                <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                  {(['mono', 'left', 'right'] as ChannelMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setChannelMode(mode)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer capitalize ${
                        channelMode === mode
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {uploadStatus.error && (
              <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400 pt-1">
                {uploadStatus.error}
              </p>
            )}
            {uploadStatus.notice && !uploadStatus.error && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 pt-1">{uploadStatus.notice}</p>
            )}
          </div>
        </div>

        {/* Built-in Test Recordings */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <AudioWaveform className="w-4 h-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Built-in Sample Recordings
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Load deterministic synthesized signals immediately before uploading your own audio.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {demos.map((d) => {
              const active = recording.id === `demo-${d.id}`;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => loadDemo(d.id)}
                  className={`text-left rounded-md border px-3 py-2.5 transition-colors cursor-pointer ${
                    active
                      ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {d.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {d.detail}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Synchronized Waveform Viewer */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Waveform view:</span>
            <div className="inline-flex flex-wrap max-w-full items-center gap-1 p-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800/80">
              {(
                [
                  { id: 'original', label: 'Original' },
                  { id: 'noisy', label: 'Original vs Noisy' },
                  { id: 'filtered', label: 'Original vs Filtered' },
                  { id: 'all', label: 'All Three' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOverlayMode(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    overlayMode === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            <label className="inline-flex items-center gap-1.5">
              <span>Start</span>
              <input
                type="number"
                min={0}
                max={Math.max(0, selection[1] - 0.01)}
                step={0.05}
                value={Number(selection[0].toFixed(2))}
                onChange={(e) => {
                  const v = Math.max(0, Math.min(selection[1] - 0.01, parseFloat(e.target.value) || 0));
                  setSelection([v, selection[1]]);
                }}
                aria-label="Selection start time in seconds"
                className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-slate-900 dark:text-slate-100"
              />
              <span>s</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span>End</span>
              <input
                type="number"
                min={Math.min(recording.duration, selection[0] + 0.01)}
                max={recording.duration}
                step={0.05}
                value={Number(selection[1].toFixed(2))}
                onChange={(e) => {
                  const v = Math.min(
                    recording.duration,
                    Math.max(selection[0] + 0.01, parseFloat(e.target.value) || recording.duration)
                  );
                  setSelection([selection[0], v]);
                }}
                aria-label="Selection end time in seconds"
                className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-slate-900 dark:text-slate-100"
              />
              <span>s</span>
            </label>
          </div>
        </div>

        <WaveformWorkbenchChart
          title={`Waveform Inspector — ${recording.name}`}
          sampleRate={recording.sampleRate}
          series={waveformSeries}
          selection={selection}
          onSelectionChange={setSelection}
          playbackTimeSec={playingTrack ? playbackTimeSec : null}
          height={260}
          testId="workbench-waveform"
        />
      </div>

      {/* Independent Synchronized Audio Playback Controls */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <AudioPlayerCard track="original" samples={activeSamples} />
        <AudioPlayerCard track="noisy" samples={mixedAudio.noisy} />
        <AudioPlayerCard track="filtered" samples={filteredAudio} />
      </div>

      {/* Live Calculated Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <MetricTile label="Sample Mean" value={stats.mean.toFixed(5)} sublabel="Selected interval" />
        <MetricTile label="Unbiased Variance" value={stats.variance.toFixed(5)} sublabel="ddof = 1" />
        <MetricTile label="Std. Deviation" value={stats.stdDev.toFixed(5)} />
        <MetricTile label="RMS Amplitude" value={stats.rms.toFixed(4)} />
        <MetricTile label="Signal Power" value={stats.power.toFixed(5)} sublabel="E{x²}" />
        <MetricTile
          label="SNR Gain (Exp 5)"
          value={`${comparisonMetrics.snrGainDb >= 0 ? '+' : ''}${comparisonMetrics.snrGainDb.toFixed(2)}`}
          unit="dB"
          tone={comparisonMetrics.snrGainDb > 0.5 && !comparisonMetrics.overFilteredWarning ? 'positive' : 'warning'}
        />
      </div>

      {/* Practical Demonstrations A–E Quick Launch */}
      <section className="space-y-3 pt-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Practical Chapter 9 Demonstrations (A–E)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Launch pre-configured experiments using real audio samples and live filtering.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {practicalDemos.map((demo) => (
            <button
              key={demo.id}
              type="button"
              onClick={demo.action}
              className="text-left rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-sky-400 dark:hover:border-sky-600 p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {demo.title}
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {demo.desc}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                Run demo
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
