import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RefreshCw, RotateCcw, Upload, Volume2 } from 'lucide-react';
import { SignalChart } from '../components/SignalChart';
import { AnimationControlsBar } from '../components/AnimationControls';
import { ColabCodePanel, MetricTile, SliderControl } from '../components/LabUI';
import { ExperimentGuide } from '../components/ExperimentGuide';
import { SIGNAL_COLORS } from '../components/signalColors';
import {
  AUDIO_PLAYBACK_RATES,
  clamp01,
  computePaddedBounds,
  progressToCount,
  slicePrefix,
  type PlaybackSpeed,
  type ViewMode,
} from '../dsp/animation';
import {
  applyZeroPhaseSOS,
  designButterworthLPFSOS,
  downsampleEnvelope,
  encodeWavBuffer,
  synthesizeDemoRecording,
  type DemoAudioId,
} from '../dsp/audioMath';
import { computeSNRdb, computeStats, welchPSD } from '../dsp/math';
import { EXP5_AUDIO_COLAB_CODE } from '../dsp/colabSnippets';

type AudioTrack = 'clean' | 'noisy' | 'filtered';

const AUDIO_SPEED_LABELS: Record<PlaybackSpeed, string> = {
  slow: 'Slow (0.6×)',
  normal: 'Normal (1×)',
  fast: 'Fast (1.5×)',
};

const TRACK_META: Record<AudioTrack, { label: string; shortLabel: string; color: string }> = {
  clean: { label: 'Original x[n]', shortLabel: 'Original x[n]', color: SIGNAL_COLORS.transmitted },
  noisy: {
    label: 'Noisy y[n] = x[n] + w[n]',
    shortLabel: 'Noisy y[n]',
    color: SIGNAL_COLORS.received,
  },
  filtered: {
    label: 'Filtered ŷ[n] (LPF)',
    shortLabel: 'Filtered ŷ[n]',
    color: SIGNAL_COLORS.correlation,
  },
};

const DEFAULTS = {
  demoId: 'speech' as DemoAudioId,
  noiseVar: 0.01,
  cutoffHz: 1800,
  filterOrder: 4 as 2 | 4,
  psdScale: 'db' as 'db' | 'linear',
  seed: 9,
};

const MAX_AUDIO_SECONDS = 6;
const MIN_AUDIO_SAMPLES = 256;

function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateWhiteGaussian(length: number, variance: number, seed: number): Float32Array {
  const out = new Float32Array(length);
  if (variance <= 0) return out;
  const std = Math.sqrt(variance);
  const rand = createSeededRng(seed);
  for (let i = 0; i < length; i += 2) {
    const u1 = Math.max(1e-12, rand());
    const u2 = rand();
    const r = Math.sqrt(-2 * Math.log(u1));
    const theta = 2 * Math.PI * u2;
    out[i] = std * r * Math.cos(theta);
    if (i + 1 < length) {
      out[i + 1] = std * r * Math.sin(theta);
    }
  }
  return out;
}

export const CourseExp5Audio: React.FC = () => {
  const [sourceMode, setSourceMode] = useState<'demo' | 'upload'>('demo');
  const [demoId, setDemoId] = useState<DemoAudioId>(DEFAULTS.demoId);
  const [uploadedAudio, setUploadedAudio] = useState<{
    name: string;
    sampleRate: number;
    samples: Float32Array;
  } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [noiseVar, setNoiseVar] = useState(DEFAULTS.noiseVar);
  const [cutoffHz, setCutoffHz] = useState(DEFAULTS.cutoffHz);
  const [filterOrder, setFilterOrder] = useState<2 | 4>(DEFAULTS.filterOrder);
  const [psdScale, setPsdScale] = useState<'db' | 'linear'>(DEFAULTS.psdScale);
  const [seed, setSeed] = useState(DEFAULTS.seed);

  const [viewMode, setViewMode] = useState<ViewMode>('static');
  const [speed, setSpeed] = useState<PlaybackSpeed>('normal');
  const [activeTrack, setActiveTrack] = useState<AudioTrack>('filtered');
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cleanAudioRef = useRef<HTMLAudioElement | null>(null);
  const noisyAudioRef = useRef<HTMLAudioElement | null>(null);
  const filteredAudioRef = useRef<HTMLAudioElement | null>(null);

  const activeSource = useMemo(() => {
    if (sourceMode === 'upload' && uploadedAudio) {
      return uploadedAudio;
    }
    const demo = synthesizeDemoRecording(demoId);
    return {
      name: demo.name,
      sampleRate: demo.sampleRate,
      samples: demo.left,
    };
  }, [sourceMode, uploadedAudio, demoId]);

  const maxCutoffHz = Math.max(400, Math.floor(activeSource.sampleRate * 0.45));
  const safeCutoffHz = Math.min(Math.max(200, cutoffHz), maxCutoffHz);

  const handleAudioUpload = async (file: File) => {
    setErrorMsg(null);
    setLoadingFile(true);
    let audioCtx: AudioContext | null = null;
    try {
      const arrayBuf = await file.arrayBuffer();
      if (arrayBuf.byteLength === 0) {
        throw new Error('The selected audio file is empty.');
      }
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        throw new Error('Web Audio API is unavailable in this browser.');
      }
      audioCtx = new AudioCtx();
      const decoded = await audioCtx.decodeAudioData(arrayBuf.slice(0));
      const totalFrames = decoded.length;
      if (totalFrames < MIN_AUDIO_SAMPLES) {
        throw new Error(`Audio clip is too short (${totalFrames} samples; minimum ${MIN_AUDIO_SAMPLES} required).`);
      }

      const maxFrames = Math.min(totalFrames, Math.floor(decoded.sampleRate * MAX_AUDIO_SECONDS));
      const mono = new Float32Array(maxFrames);
      const chCount = decoded.numberOfChannels;
      if (chCount < 1) {
        throw new Error('Audio file contains no playable channels.');
      }
      for (let c = 0; c < chCount; c++) {
        const ch = decoded.getChannelData(c);
        for (let i = 0; i < maxFrames; i++) {
          mono[i] += ch[i] / chCount;
        }
      }

      let peak = 0;
      for (let i = 0; i < maxFrames; i++) {
        if (!Number.isFinite(mono[i])) {
          throw new Error('Audio file contains invalid non-finite samples.');
        }
        const a = Math.abs(mono[i]);
        if (a > peak) peak = a;
      }
      if (peak > 1e-6) {
        // Normalize peak gently to 0.75 so noise levels stay directly comparable
        const scale = 0.75 / peak;
        for (let i = 0; i < maxFrames; i++) mono[i] *= scale;
      }

      setUploadedAudio({
        name: file.name,
        sampleRate: decoded.sampleRate,
        samples: mono,
      });
      setSourceMode('upload');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to decode the uploaded audio file. Try a short WAV, MP3, or OGG clip.';
      setErrorMsg(msg);
    } finally {
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
      }
      setLoadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const results = useMemo(() => {
    const clean = activeSource.samples;
    const fs = activeSource.sampleRate;
    const n = clean.length;
    const noise = generateWhiteGaussian(n, noiseVar, seed + 500);

    const noisy = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      noisy[i] = clean[i] + noise[i];
    }

    const sos = designButterworthLPFSOS(filterOrder, safeCutoffHz, fs);
    const filtered = applyZeroPhaseSOS(noisy, sos);

    const cleanArr = Array.from(clean);
    const noisyArr = Array.from(noisy);
    const filteredArr = Array.from(filtered);
    const residualAfterFilter = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      residualAfterFilter[i] = filteredArr[i] - cleanArr[i];
    }

    const cleanStats = computeStats(cleanArr);
    const noisyStats = computeStats(noisyArr);
    const filteredStats = computeStats(filteredArr);

    const snrNoisyDb = noiseVar > 0 ? computeSNRdb(cleanArr, Array.from(noise)) : Infinity;
    const snrFilteredDb = computeSNRdb(cleanArr, residualAfterFilter);
    const snrGainDb =
      Number.isFinite(snrNoisyDb) && Number.isFinite(snrFilteredDb)
        ? snrFilteredDb - snrNoisyDb
        : null;

    // Preview waveforms over the highest-energy active window (~0.12 s)
    const previewLen = Math.min(n, Math.max(400, Math.floor(fs * 0.12)));
    let previewStart = 0;
    if (n > previewLen) {
      const step = Math.max(1, Math.floor(previewLen / 4));
      let bestEnergy = -1;
      for (let start = 0; start + previewLen <= n; start += step) {
        let energy = 0;
        for (let j = 0; j < previewLen; j += 4) {
          const v = clean[start + j];
          energy += v * v;
        }
        if (energy > bestEnergy) {
          bestEnergy = energy;
          previewStart = start;
        }
      }
    }
    const previewEnd = previewStart + previewLen;
    const cleanEnv = downsampleEnvelope(clean.subarray(previewStart, previewEnd), 500);
    const noisyEnv = downsampleEnvelope(noisy.subarray(previewStart, previewEnd), 500);
    const filteredEnv = downsampleEnvelope(filtered.subarray(previewStart, previewEnd), 500);
    const timeMs = cleanEnv.indices.map((idx) => ((previewStart + idx) / fs) * 1000);

    // Full-clip envelope overview for synchronized playback cursor and click-to-seek
    const overviewCleanEnv = downsampleEnvelope(clean, 600);
    const overviewNoisyEnv = downsampleEnvelope(noisy, 600);
    const overviewFilteredEnv = downsampleEnvelope(filtered, 600);
    const overviewTimeMs = overviewCleanEnv.indices.map((idx) => (idx / fs) * 1000);
    const durationSec = n / fs;

    // Welch PSD (Hann window, 50% overlap) — NO spectrogram
    const nperseg = Math.min(512, Math.max(64, 1 << Math.floor(Math.log2(n / 2))));
    const psdClean = welchPSD(cleanArr, fs, nperseg, 0.5, 'hann');
    const psdNoisy = welchPSD(noisyArr, fs, nperseg, 0.5, 'hann');
    const psdFiltered = welchPSD(filteredArr, fs, nperseg, 0.5, 'hann');

    return {
      clean,
      noisy,
      filtered,
      fs,
      n,
      durationSec,
      nperseg,
      cleanStats,
      noisyStats,
      filteredStats,
      snrNoisyDb,
      snrFilteredDb,
      snrGainDb,
      timeMs,
      previewClean: cleanEnv.values,
      previewNoisy: noisyEnv.values,
      previewFiltered: filteredEnv.values,
      overviewTimeMs,
      overviewClean: overviewCleanEnv.values,
      overviewNoisy: overviewNoisyEnv.values,
      overviewFiltered: overviewFilteredEnv.values,
      psdClean,
      psdNoisy,
      psdFiltered,
    };
  }, [activeSource, noiseVar, safeCutoffHz, filterOrder, seed]);

  // Playable WAV Blob URLs with clean revocation
  const [audioUrls, setAudioUrls] = useState<{
    clean: string;
    noisy: string;
    filtered: string;
  } | null>(null);

  useEffect(() => {
    const cleanUrl = URL.createObjectURL(
      new Blob([encodeWavBuffer(results.clean, results.fs)], { type: 'audio/wav' })
    );
    const noisyUrl = URL.createObjectURL(
      new Blob([encodeWavBuffer(results.noisy, results.fs)], { type: 'audio/wav' })
    );
    const filteredUrl = URL.createObjectURL(
      new Blob([encodeWavBuffer(results.filtered, results.fs)], { type: 'audio/wav' })
    );

    setAudioUrls({ clean: cleanUrl, noisy: noisyUrl, filtered: filteredUrl });
    setIsAudioPlaying(false);
    setCurrentTimeSec(0);

    return () => {
      URL.revokeObjectURL(cleanUrl);
      URL.revokeObjectURL(noisyUrl);
      URL.revokeObjectURL(filteredUrl);
    };
  }, [results.clean, results.noisy, results.filtered, results.fs]);

  const getAudioEl = useCallback((track: AudioTrack): HTMLAudioElement | null => {
    if (track === 'clean') return cleanAudioRef.current;
    if (track === 'noisy') return noisyAudioRef.current;
    return filteredAudioRef.current;
  }, []);

  const pauseAllExcept = useCallback((except: AudioTrack | null) => {
    (['clean', 'noisy', 'filtered'] as const).forEach((t) => {
      if (t === except) return;
      const el =
        t === 'clean'
          ? cleanAudioRef.current
          : t === 'noisy'
            ? noisyAudioRef.current
            : filteredAudioRef.current;
      if (el && !el.paused) {
        el.pause();
      }
    });
  }, []);

  // Keep HTML5 audio playbackRate synced with Slow/Normal/Fast control
  useEffect(() => {
    const rate = AUDIO_PLAYBACK_RATES[speed];
    [cleanAudioRef.current, noisyAudioRef.current, filteredAudioRef.current].forEach((el) => {
      if (el) {
        el.playbackRate = rate;
      }
    });
  }, [speed, audioUrls]);

  // Smooth rAF cursor tracking driven directly by active <audio> currentTime
  useEffect(() => {
    if (!isAudioPlaying) return;
    let rafId = 0;
    const tick = () => {
      const el = getAudioEl(activeTrack);
      if (el) {
        setCurrentTimeSec(el.currentTime);
        if (el.ended || el.paused) {
          setIsAudioPlaying(false);
          return;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isAudioPlaying, activeTrack, getAudioEl]);

  const safeDurationSec = Math.max(0.01, results.durationSec);
  const isAnim = viewMode === 'animation';
  const progress = isAnim ? clamp01(currentTimeSec / safeDurationSec) : 1;
  const completed = isAnim && !isAudioPlaying && currentTimeSec >= safeDurationSec - 0.03;

  const handleModeChange = useCallback(
    (nextMode: ViewMode) => {
      pauseAllExcept(null);
      setIsAudioPlaying(false);
      setViewMode(nextMode);
      if (nextMode === 'animation') {
        [cleanAudioRef.current, noisyAudioRef.current, filteredAudioRef.current].forEach((el) => {
          if (el) el.currentTime = 0;
        });
        setCurrentTimeSec(0);
      }
    },
    [pauseAllExcept]
  );

  const handleTogglePlay = useCallback(() => {
    const el = getAudioEl(activeTrack);
    if (!el) return;
    if (isAudioPlaying && !el.paused) {
      el.pause();
      setIsAudioPlaying(false);
      return;
    }
    pauseAllExcept(activeTrack);
    setViewMode('animation');
    el.playbackRate = AUDIO_PLAYBACK_RATES[speed];
    if (el.currentTime >= safeDurationSec - 0.03 || el.ended) {
      el.currentTime = 0;
      setCurrentTimeSec(0);
    }
    setIsAudioPlaying(true);
    void el.play().catch(() => {
      setIsAudioPlaying(false);
    });
  }, [activeTrack, getAudioEl, isAudioPlaying, pauseAllExcept, safeDurationSec, speed]);

  const handleResetPlayback = useCallback(() => {
    pauseAllExcept(null);
    setIsAudioPlaying(false);
    setViewMode('animation');
    [cleanAudioRef.current, noisyAudioRef.current, filteredAudioRef.current].forEach((el) => {
      if (el) el.currentTime = 0;
    });
    setCurrentTimeSec(0);
  }, [pauseAllExcept]);

  const handleSeekProgress = useCallback(
    (nextProgress: number) => {
      const clamped = clamp01(nextProgress);
      const targetSec = clamped * safeDurationSec;
      setViewMode('animation');
      [cleanAudioRef.current, noisyAudioRef.current, filteredAudioRef.current].forEach((el) => {
        if (el) el.currentTime = targetSec;
      });
      setCurrentTimeSec(targetSec);
    },
    [safeDurationSec]
  );

  const handleAudioElementPlay = useCallback(
    (track: AudioTrack) => {
      pauseAllExcept(track);
      setActiveTrack(track);
      setViewMode('animation');
      const el = getAudioEl(track);
      if (el) {
        el.playbackRate = AUDIO_PLAYBACK_RATES[speed];
        setCurrentTimeSec(el.currentTime);
      }
      setIsAudioPlaying(true);
    },
    [getAudioEl, pauseAllExcept, speed]
  );

  const handleAudioElementPause = useCallback(
    (track: AudioTrack) => {
      if (track === activeTrack) {
        const el = getAudioEl(track);
        if (el) setCurrentTimeSec(el.currentTime);
        setIsAudioPlaying(false);
      }
    },
    [activeTrack, getAudioEl]
  );

  const handleAudioElementEnded = useCallback(
    (track: AudioTrack) => {
      if (track === activeTrack) {
        setCurrentTimeSec(results.durationSec);
        setIsAudioPlaying(false);
      }
    },
    [activeTrack, results.durationSec]
  );

  const handleAudioElementSeeked = useCallback(
    (track: AudioTrack) => {
      const el = getAudioEl(track);
      if (el && track === activeTrack) {
        setCurrentTimeSec(el.currentTime);
      }
    },
    [activeTrack, getAudioEl]
  );

  const activeTrackMeta = TRACK_META[activeTrack];
  const currentTimeMs = currentTimeSec * 1000;
  const overviewDurationMs = safeDurationSec * 1000;
  const showCursor = isAnim || isAudioPlaying;
  const overviewCursor = showCursor
    ? {
        x: currentTimeMs,
        label: `${currentTimeSec.toFixed(2)} s`,
        color: activeTrackMeta.color,
      }
    : null;

  const previewStartMs = results.timeMs[0] ?? 0;
  const previewEndMs = results.timeMs[results.timeMs.length - 1] ?? 0;
  const detailCursor =
    showCursor && currentTimeMs >= previewStartMs && currentTimeMs <= previewEndMs
      ? {
          x: currentTimeMs,
          label: `${currentTimeMs.toFixed(1)} ms`,
          color: activeTrackMeta.color,
        }
      : null;

  const overviewYDomain = useMemo(
    () =>
      computePaddedBounds([
        results.overviewNoisy,
        results.overviewClean,
        results.overviewFiltered,
      ]),
    [results.overviewNoisy, results.overviewClean, results.overviewFiltered]
  );

  const detailYDomain = useMemo(
    () =>
      computePaddedBounds([
        results.previewNoisy,
        results.previewClean,
        results.previewFiltered,
      ]),
    [results.previewNoisy, results.previewClean, results.previewFiltered]
  );

  const psdNoisyFullY = psdScale === 'db' ? results.psdNoisy.psdDb : results.psdNoisy.psd;
  const psdCleanFullY = psdScale === 'db' ? results.psdClean.psdDb : results.psdClean.psd;
  const psdFilteredFullY = psdScale === 'db' ? results.psdFiltered.psdDb : results.psdFiltered.psd;

  const psdYDomain = useMemo(
    () => computePaddedBounds([psdNoisyFullY, psdCleanFullY, psdFilteredFullY]),
    [psdNoisyFullY, psdCleanFullY, psdFilteredFullY]
  );

  const visiblePsdCount = isAnim
    ? progressToCount(progress, results.psdClean.frequencies.length, 2)
    : results.psdClean.frequencies.length;
  const plotPsdFreq = isAnim
    ? slicePrefix(results.psdClean.frequencies, visiblePsdCount)
    : results.psdClean.frequencies;
  const plotPsdNoisyY = isAnim ? slicePrefix(psdNoisyFullY, visiblePsdCount) : psdNoisyFullY;
  const plotPsdCleanY = isAnim ? slicePrefix(psdCleanFullY, visiblePsdCount) : psdCleanFullY;
  const plotPsdFilteredY = isAnim
    ? slicePrefix(psdFilteredFullY, visiblePsdCount)
    : psdFilteredFullY;
  const activePsdFreq = plotPsdFreq[plotPsdFreq.length - 1] ?? 0;

  const handleReset = () => {
    pauseAllExcept(null);
    setIsAudioPlaying(false);
    setCurrentTimeSec(0);
    setViewMode('static');
    setSpeed('normal');
    setSourceMode('demo');
    setDemoId(DEFAULTS.demoId);
    setNoiseVar(DEFAULTS.noiseVar);
    setCutoffHz(DEFAULTS.cutoffHz);
    setFilterOrder(DEFAULTS.filterOrder);
    setPsdScale(DEFAULTS.psdScale);
    setSeed(DEFAULTS.seed);
    setErrorMsg(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Experiment 5A · Audio Signal &amp; Noise Analysis · Chapter 9 Sections 9.43–9.52, 9.57.2
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Audio Noise, Welch PSD &amp; Low-Pass Filtering
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Inspect a built-in signal or upload a short audio clip, add controlled zero-mean
            Gaussian noise, listen to clean vs noisy vs filtered playback, and compare mean,
            variance, SNR, and Welch PSD before and after a basic Butterworth low-pass filter.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSeed((s) => s + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            New Noise
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-xs text-red-800 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Audio loading error:</strong> {errorMsg} Showing your previous valid audio
            signal without zero-filling.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-6 items-start">
        <aside className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Audio Signal Source
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setSourceMode('demo')}
                className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  sourceMode === 'demo'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sample Audio
              </button>
              <button
                type="button"
                onClick={() => {
                  if (uploadedAudio) {
                    setSourceMode('upload');
                  } else {
                    fileInputRef.current?.click();
                  }
                }}
                className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  sourceMode === 'upload'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Local File
              </button>
            </div>

            {sourceMode === 'demo' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Built-in signal
                </label>
                <select
                  aria-label="Built-in audio sample"
                  value={demoId}
                  onChange={(e) => setDemoId(e.target.value as DemoAudioId)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="speech">Speech-like Formants (16 kHz)</option>
                  <option value="periodic">Periodic Harmonic Tone (16 kHz)</option>
                </select>
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span className="truncate">{uploadedAudio?.name ?? 'No file loaded yet'}</span>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleAudioUpload(file);
              }}
            />
            <button
              type="button"
              disabled={loadingFile}
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {loadingFile ? 'Decoding audio…' : 'Upload Short Audio (WAV/MP3)'}
            </button>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Processed locally (first {MAX_AUDIO_SECONDS} s, converted to mono). Files stay on your
              device.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <SliderControl
              id="exp5a-noisevar"
              label="Noise variance σ_w²"
              value={noiseVar}
              min={0}
              max={0.16}
              step={0.002}
              format={(v) => `${v.toFixed(3)} (σ=${Math.sqrt(v).toFixed(3)})`}
              onChange={setNoiseVar}
              helper="Zero-mean white Gaussian noise w[n]."
            />
            <SliderControl
              id="exp5a-cutoff"
              label="LPF cutoff f_c"
              value={safeCutoffHz}
              min={200}
              max={maxCutoffHz}
              step={100}
              unit="Hz"
              onChange={setCutoffHz}
              helper="Butterworth low-pass cutoff (Nyquist = f_s / 2)."
            />
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Butterworth order
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {([2, 4] as const).map((ord) => (
                  <button
                    key={ord}
                    type="button"
                    onClick={() => setFilterOrder(ord)}
                    className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      filterOrder === ord
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Order {ord}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                PSD vertical scale
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {(['db', 'linear'] as const).map((scale) => (
                  <button
                    key={scale}
                    type="button"
                    onClick={() => setPsdScale(scale)}
                    className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      psdScale === scale
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {scale === 'db' ? 'Log (dB/Hz)' : 'Linear (V²/Hz)'}
                  </button>
                ))}
              </div>
            </div>
            <SliderControl
              id="exp5a-seed"
              label="Random seed"
              value={seed}
              min={1}
              max={100}
              step={1}
              onChange={setSeed}
            />
          </div>

          <p className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <strong>Strict Chapter 9 scope:</strong> Uses waveform, mean, variance, SNR, Welch PSD,
            and a basic Butterworth low-pass filter. No spectrograms or adaptive filtering.
          </p>
        </aside>

        <div className="space-y-4 min-w-0">
          <AnimationControlsBar
            testIdPrefix="exp5a"
            mode={viewMode}
            onModeChange={handleModeChange}
            isPlaying={isAudioPlaying}
            onTogglePlay={handleTogglePlay}
            onReset={handleResetPlayback}
            speed={speed}
            onSpeedChange={setSpeed}
            speedLabels={AUDIO_SPEED_LABELS}
            progress={progress}
            staticScrubberProgress={clamp01(currentTimeSec / safeDurationSec)}
            onSeek={handleSeekProgress}
            completed={completed}
            positionLabel={`${Math.min(currentTimeSec, results.durationSec).toFixed(2)} / ${results.durationSec.toFixed(2)} s`}
            helperText="Synced to active audio player · click overview to seek"
            extraIndicator={
              <span className="inline-flex items-center gap-1.5 text-[10px] font-sans font-medium text-slate-600 dark:text-slate-300">
                <span
                  className="inline-block w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: activeTrackMeta.color }}
                  aria-hidden="true"
                />
                {activeTrackMeta.shortLabel}
              </span>
            }
          />

          {/* Playable Clean / Noisy / Filtered Audio Bar */}
          {audioUrls && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['clean', 'noisy', 'filtered'] as const).map((trackId) => {
                const meta = TRACK_META[trackId];
                const url =
                  trackId === 'clean'
                    ? audioUrls.clean
                    : trackId === 'noisy'
                      ? audioUrls.noisy
                      : audioUrls.filtered;
                const refObj =
                  trackId === 'clean'
                    ? cleanAudioRef
                    : trackId === 'noisy'
                      ? noisyAudioRef
                      : filteredAudioRef;
                const isActive = activeTrack === trackId;

                return (
                  <div
                    key={trackId}
                    className={`rounded-lg border bg-white dark:bg-[#111827] px-3.5 py-2.5 space-y-1.5 transition-colors ${
                      isActive
                        ? 'border-sky-500/80 dark:border-sky-500/70 ring-1 ring-sky-500/20'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (trackId !== activeTrack) {
                          pauseAllExcept(null);
                          setIsAudioPlaying(false);
                          setActiveTrack(trackId);
                          const nextEl = getAudioEl(trackId);
                          if (nextEl) {
                            nextEl.currentTime = currentTimeSec;
                            nextEl.playbackRate = AUDIO_PLAYBACK_RATES[speed];
                          }
                        }
                      }}
                      className="flex items-center justify-between gap-2 w-full text-left text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                      aria-pressed={isActive}
                      aria-label={`Select ${meta.label} as synced track`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="truncate">{meta.label}</span>
                      </span>
                      {isActive && (
                        <span className="text-[10px] font-medium text-sky-700 dark:text-sky-400 shrink-0">
                          Synced
                        </span>
                      )}
                    </button>
                    <audio
                      ref={refObj}
                      controls
                      src={url}
                      preload="metadata"
                      className="w-full h-8"
                      aria-label={meta.label}
                      onPlay={() => handleAudioElementPlay(trackId)}
                      onPause={() => handleAudioElementPause(trackId)}
                      onEnded={() => handleAudioElementEnded(trackId)}
                      onSeeked={() => handleAudioElementSeeked(trackId)}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Full-clip overview waveform with live playback cursor and click-to-seek */}
          <SignalChart
            testId="exp5a-overview-chart"
            title="Full-Clip Waveform Overview (Click to Seek)"
            subtitle={`0–${overviewDurationMs.toFixed(0)} ms · ${results.n.toLocaleString()} samples · ${
              activeTrackMeta.shortLabel
            } synced to playback cursor`}
            xLabel="Time (ms)"
            yLabel="Amplitude"
            height={170}
            xDomain={[0, overviewDurationMs]}
            yDomain={overviewYDomain}
            cursor={overviewCursor}
            onSeekX={(xMs) => handleSeekProgress(xMs / overviewDurationMs)}
            series={[
              {
                id: 'ov-noisy',
                label: 'Noisy y[n]',
                x: results.overviewTimeMs,
                y: results.overviewNoisy,
                color: SIGNAL_COLORS.received,
                strokeWidth: 1.0,
                opacity: 0.55,
              },
              {
                id: 'ov-clean',
                label: 'Original x[n]',
                x: results.overviewTimeMs,
                y: results.overviewClean,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.25,
                opacity: 0.8,
              },
              {
                id: 'ov-filtered',
                label: 'Filtered ŷ[n]',
                x: results.overviewTimeMs,
                y: results.overviewFiltered,
                color: SIGNAL_COLORS.correlation,
                strokeWidth: 1.35,
              },
            ]}
          />

          <SignalChart
            testId="exp5a-noisy-chart"
            title="Waveform Detail: Original x[n] vs Noisy y[n]"
            subtitle={`${activeSource.name} · f_s = ${results.fs.toLocaleString()} Hz · Active window ${previewStartMs.toFixed(0)}–${previewEndMs.toFixed(0)} ms`}
            xLabel="Time (ms)"
            yLabel="Amplitude"
            height={220}
            xDomain={[previewStartMs, previewEndMs]}
            yDomain={detailYDomain}
            cursor={detailCursor}
            series={[
              {
                id: 'noisy',
                label: 'Noisy y[n]',
                x: results.timeMs,
                y: results.previewNoisy,
                color: SIGNAL_COLORS.received,
                strokeWidth: 1.25,
                opacity: 0.85,
              },
              {
                id: 'clean',
                label: 'Original x[n]',
                x: results.timeMs,
                y: results.previewClean,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.75,
              },
            ]}
          />

          <SignalChart
            testId="exp5a-filtered-chart"
            title={`Waveform Detail: Noisy y[n] vs Butterworth LPF Output (f_c = ${safeCutoffHz} Hz, order ${filterOrder})`}
            subtitle="Zero-phase forward-backward filtering attenuates high-frequency noise fluctuations"
            xLabel="Time (ms)"
            yLabel="Amplitude"
            height={220}
            xDomain={[previewStartMs, previewEndMs]}
            yDomain={detailYDomain}
            cursor={detailCursor}
            series={[
              {
                id: 'noisy-ref',
                label: 'Noisy y[n]',
                x: results.timeMs,
                y: results.previewNoisy,
                color: SIGNAL_COLORS.received,
                strokeWidth: 1.15,
                opacity: 0.65,
              },
              {
                id: 'filtered',
                label: 'Filtered ŷ[n]',
                x: results.timeMs,
                y: results.previewFiltered,
                color: SIGNAL_COLORS.correlation,
                strokeWidth: 1.8,
              },
            ]}
          />

          <SignalChart
            testId="exp5a-psd-chart"
            title="Welch Power Spectral Density: Original vs Noisy vs Filtered"
            subtitle={`f_s = ${results.fs.toLocaleString()} Hz · nperseg = ${results.nperseg}, overlap = 50%, Hann window${
              isAnim ? ` · Frequency sweep 0–${activePsdFreq.toFixed(0)} Hz` : ''
            }`}
            xLabel="Frequency (Hz)"
            yLabel={psdScale === 'db' ? 'PSD (dB/Hz)' : 'PSD (V²/Hz)'}
            height={260}
            showZeroLine={false}
            xDomain={[0, results.fs / 2]}
            yDomain={psdYDomain}
            cursor={
              isAnim
                ? {
                    x: activePsdFreq,
                    label: `${activePsdFreq.toFixed(0)} Hz`,
                    color: SIGNAL_COLORS.correlation,
                  }
                : null
            }
            series={[
              {
                id: 'psd-noisy',
                label: 'Noisy PSD',
                x: plotPsdFreq,
                y: plotPsdNoisyY,
                color: SIGNAL_COLORS.received,
                strokeWidth: 1.35,
                opacity: 0.9,
              },
              {
                id: 'psd-clean',
                label: 'Original PSD',
                x: plotPsdFreq,
                y: plotPsdCleanY,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.6,
              },
              {
                id: 'psd-filtered',
                label: 'Filtered PSD',
                x: plotPsdFreq,
                y: plotPsdFilteredY,
                color: SIGNAL_COLORS.correlation,
                strokeWidth: 1.85,
              },
            ]}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile
              label="Original Mean / Var"
              value={results.cleanStats.mean.toFixed(4)}
              sublabel={`s² = ${results.cleanStats.variance.toFixed(4)}`}
            />
            <MetricTile
              label="Noisy SNR (dB)"
              value={Number.isFinite(results.snrNoisyDb) ? `${results.snrNoisyDb.toFixed(1)} dB` : '∞'}
              sublabel={`s² = ${results.noisyStats.variance.toFixed(4)}`}
            />
            <MetricTile
              label="Filtered SNR (dB)"
              value={Number.isFinite(results.snrFilteredDb) ? `${results.snrFilteredDb.toFixed(1)} dB` : '∞'}
              sublabel={`s² = ${results.filteredStats.variance.toFixed(4)}`}
            />
            <MetricTile
              label="SNR Change (ΔSNR)"
              value={
                results.snrGainDb !== null
                  ? `${results.snrGainDb >= 0 ? '+' : ''}${results.snrGainDb.toFixed(1)} dB`
                  : '—'
              }
              sublabel={`Cutoff f_c = ${safeCutoffHz} Hz`}
            />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Before vs After Filtering Comparison
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-semibold">Signal Stage</th>
                    <th className="py-2.5 px-3 font-semibold">Mean μ̂</th>
                    <th className="py-2.5 px-3 font-semibold">Variance s²</th>
                    <th className="py-2.5 px-3 font-semibold">Std Dev s</th>
                    <th className="py-2.5 px-4 font-semibold">SNR vs Original</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  <tr>
                    <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-slate-100">Original x[n]</td>
                    <td className="py-2.5 px-3">{results.cleanStats.mean.toFixed(5)}</td>
                    <td className="py-2.5 px-3">{results.cleanStats.variance.toFixed(5)}</td>
                    <td className="py-2.5 px-3">{results.cleanStats.stdDev.toFixed(5)}</td>
                    <td className="py-2.5 px-4">Reference</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-slate-100">Noisy y[n]</td>
                    <td className="py-2.5 px-3">{results.noisyStats.mean.toFixed(5)}</td>
                    <td className="py-2.5 px-3">{results.noisyStats.variance.toFixed(5)}</td>
                    <td className="py-2.5 px-3">{results.noisyStats.stdDev.toFixed(5)}</td>
                    <td className="py-2.5 px-4">
                      {Number.isFinite(results.snrNoisyDb) ? `${results.snrNoisyDb.toFixed(2)} dB` : '∞'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 font-sans font-medium text-slate-900 dark:text-slate-100">Filtered ŷ[n]</td>
                    <td className="py-2.5 px-3">{results.filteredStats.mean.toFixed(5)}</td>
                    <td className="py-2.5 px-3">{results.filteredStats.variance.toFixed(5)}</td>
                    <td className="py-2.5 px-3">{results.filteredStats.stdDev.toFixed(5)}</td>
                    <td className="py-2.5 px-4">
                      {Number.isFinite(results.snrFilteredDb) ? `${results.snrFilteredDb.toFixed(2)} dB` : '∞'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <ExperimentGuide
            objective="Analyze how additive white Gaussian noise affects an audio signal in the time and frequency domains, and measure how a basic Butterworth low-pass filter changes signal variance, PSD, and SNR."
            theory="Passing white noise through an LTI filter shapes its spectrum via S_Y(e^{jω}) = |H(e^{jω})|² S_W(e^{jω}). A low-pass filter passes lower-frequency speech/tone energy while attenuating flat noise power above f_c, reducing noise variance and improving SNR when the useful signal lives mostly below f_c."
            equation="y[n] = x[n] + w[n]     |     S_Y(e^{jω}) = |H(e^{jω})|² · S_W(e^{jω})     |     SNR_dB = 10 log₁₀(P_signal / P_noise)"
            equationCaption="Basic Butterworth low-pass filter applied zero-phase (forward–backward). PSD estimated with Welch's method (Hann window, 50% overlap)."
            controlsDescription="Choose a built-in signal or upload a short WAV/MP3 clip, adjust Gaussian noise variance σ_w², Butterworth cutoff f_c and order, PSD scale (dB or linear), and random seed. Use the three audio players to hear the difference."
            graphDescription="Top & middle: time-domain waveforms of original (blue), noisy (orange), and filtered (purple) audio. Bottom: Welch PSD curves showing the flat broadband noise floor dropping sharply above f_c after filtering."
            expectedObservation="Adding white Gaussian noise lifts the PSD floor uniformly across all frequencies. Filtering sharply attenuates PSD above f_c, lowering total variance and improving SNR. Setting f_c too low removes useful signal harmonics and hurts SNR."
            actualResult={`${activeSource.name} (f_s=${results.fs} Hz, N=${results.n}) | Clean s²=${results.cleanStats.variance.toFixed(4)} | Noisy s²=${results.noisyStats.variance.toFixed(4)}, SNR=${Number.isFinite(results.snrNoisyDb) ? `${results.snrNoisyDb.toFixed(2)} dB` : 'inf'} | Filtered s²=${results.filteredStats.variance.toFixed(4)}, SNR=${Number.isFinite(results.snrFilteredDb) ? `${results.snrFilteredDb.toFixed(2)} dB` : 'inf'}`}
            interpretation="Noise reduction is always a trade-off between suppressing out-of-band noise and preserving useful signal bandwidth (Ch. 9.62 Q9). Limitation: a fixed low-pass filter cannot remove in-band noise overlapping speech frequencies."
          />

          <ColabCodePanel title="Experiment 5A (Audio Signal & Noise Analysis)" code={EXP5_AUDIO_COLAB_CODE} />
        </div>
      </div>
    </div>
  );
};
