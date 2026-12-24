import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  AudioComparisonMetrics,
  AudioFilterConfig,
  AudioNoiseConfig,
  ChannelMode,
  DemoAudioId,
  FilterValidationResult,
  applyAudioFilter,
  computeAudioComparisonMetrics,
  extractChannel,
  mixAudioNoise,
  synthesizeDemoRecording,
} from '../dsp/audioMath';
import {
  DecodedAudioRecording,
  createAudioBufferFromSamples,
  decodeAudioFile,
  getAudioContext,
} from '../audio/audioEngine';

export type TrackKey = 'original' | 'noisy' | 'filtered';

export interface Exp1Snapshot {
  distribution: 'gaussian' | 'uniform';
  n: number;
  mean: number;
  variance: number;
  r1Mean: number;
  r1Var: number;
  r2Mean: number;
  r2Var: number;
  seed: number;
}

export interface Exp2Snapshot {
  sourceLabel: string;
  n: number;
  mean: number;
  variance: number;
  stdDev: number;
  rms: number;
  power: number;
}

export interface Exp3Snapshot {
  sourceLabel: string;
  normMode: 'biased' | 'unbiased' | 'normalized';
  selectedLag: number;
  selectedValue: number;
  xcorrPeakLag: number;
  xcorrPeakDelayMs: number;
  xcorrPeakVal: number;
}

export interface Exp4Snapshot {
  sourceLabel: string;
  windowType: string;
  segmentLength: number;
  overlapPct: number;
  peakFreqHz: number;
  peakPsdDb: number;
  avgPower: number;
}

interface AudioLabContextValue {
  recording: DecodedAudioRecording;
  secondaryRecording: DecodedAudioRecording | null;
  channelMode: ChannelMode;
  setChannelMode: (mode: ChannelMode) => void;
  selection: [number, number]; // [startSec, endSec]
  setSelection: (range: [number, number]) => void;
  activeSamples: Float32Array; // currently selected channel (full duration)
  uploadStatus: { loading: boolean; error: string | null; notice: string | null };
  loadDemo: (id: DemoAudioId) => void;
  uploadAudioFile: (file: File) => Promise<boolean>;
  uploadSecondaryAudioFile: (file: File) => Promise<boolean>;
  clearSecondaryAudio: () => void;

  // Noise & Filter pipeline shared across Workbench, Exp 1, Exp 2, Exp 3, Exp 4, Exp 5, and Results
  noiseConfig: AudioNoiseConfig;
  updateNoiseConfig: (patch: Partial<AudioNoiseConfig>) => void;
  filterConfig: AudioFilterConfig;
  updateFilterConfig: (patch: Partial<AudioFilterConfig>) => void;
  mixedAudio: {
    noise: Float32Array;
    noisy: Float32Array;
    signalPower: number;
    noisePower: number;
    snrDb: number;
  };
  filteredAudio: Float32Array;
  filterValidation: FilterValidationResult;
  comparisonMetrics: AudioComparisonMetrics;

  // Synchronized single-active Web Audio playback
  playingTrack: TrackKey | null;
  playbackTimeSec: number;
  volume: number;
  setVolume: (v: number) => void;
  togglePlayTrack: (track: TrackKey, fromSelection?: boolean) => void;
  stopPlayback: () => void;
  seekPlayback: (timeSec: number, track?: TrackKey) => void;

  // Cross-experiment reporting snapshots
  exp1Snapshot: Exp1Snapshot | null;
  setExp1Snapshot: (s: Exp1Snapshot) => void;
  exp2Snapshot: Exp2Snapshot | null;
  setExp2Snapshot: (s: Exp2Snapshot) => void;
  exp3Snapshot: Exp3Snapshot | null;
  setExp3Snapshot: (s: Exp3Snapshot) => void;
  exp4Snapshot: Exp4Snapshot | null;
  setExp4Snapshot: (s: Exp4Snapshot) => void;
}

const DEFAULT_NOISE_CONFIG: AudioNoiseConfig = {
  type: 'gaussian',
  intensity: 0.08,
  arCoeff: 0.78,
  sinFreqHz: 400,
  sinAmplitude: 0.14,
  includeWhiteInCombo: true,
  includeHumInCombo: true,
  includeCorrelatedInCombo: false,
  seed: 42,
};

const DEFAULT_FILTER_CONFIG: AudioFilterConfig = {
  type: 'lowpass',
  cutoffHz: 2600,
  lowCutoffHz: 250,
  highCutoffHz: 3000,
  order: 4,
  notchHz: 400,
  notchQ: 14,
  zeroPhase: true,
};

function makeDemo(id: DemoAudioId): DecodedAudioRecording {
  const d = synthesizeDemoRecording(id);
  return {
    id: `demo-${id}`,
    name: d.name,
    description: d.description,
    sourceType: 'demo',
    sampleRate: d.sampleRate,
    duration: d.left.length / d.sampleRate,
    numSamples: d.left.length,
    numChannels: d.right ? 2 : 1,
    left: d.left,
    right: d.right,
  };
}

const AudioLabContext = createContext<AudioLabContextValue | null>(null);

export const AudioLabProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [recording, setRecording] = useState<DecodedAudioRecording>(() => makeDemo('speech'));
  const [secondaryRecording, setSecondaryRecording] = useState<DecodedAudioRecording | null>(null);
  const [channelMode, setChannelMode] = useState<ChannelMode>('mono');
  const [selection, setSelection] = useState<[number, number]>([0, 2.4]);
  const [uploadStatus, setUploadStatus] = useState<{
    loading: boolean;
    error: string | null;
    notice: string | null;
  }>({ loading: false, error: null, notice: null });

  const [noiseConfig, setNoiseConfig] = useState<AudioNoiseConfig>(DEFAULT_NOISE_CONFIG);
  const [filterConfig, setFilterConfig] = useState<AudioFilterConfig>(DEFAULT_FILTER_CONFIG);

  const [exp1Snapshot, setExp1Snapshot] = useState<Exp1Snapshot | null>(null);
  const [exp2Snapshot, setExp2Snapshot] = useState<Exp2Snapshot | null>(null);
  const [exp3Snapshot, setExp3Snapshot] = useState<Exp3Snapshot | null>(null);
  const [exp4Snapshot, setExp4Snapshot] = useState<Exp4Snapshot | null>(null);

  // Audio playback state
  const [playingTrack, setPlayingTrack] = useState<TrackKey | null>(null);
  const [playbackTimeSec, setPlaybackTimeSec] = useState(0);
  const [volume, setVolumeState] = useState(0.8);

  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const startCtxTimeRef = useRef(0);
  const startOffsetRef = useRef(0);
  const activeEndRef = useRef(0);

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.onended = null;
        sourceRef.current.stop();
        sourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      sourceRef.current = null;
    }
    setPlayingTrack(null);
  }, []);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolumeState(clamped);
    if (gainRef.current) {
      gainRef.current.gain.value = clamped;
    }
  }, []);

  const loadDemo = useCallback(
    (id: DemoAudioId) => {
      stopPlayback();
      const rec = makeDemo(id);
      setRecording(rec);
      setChannelMode('mono');
      setSelection([0, rec.duration]);
      setPlaybackTimeSec(0);
      setUploadStatus({
        loading: false,
        error: null,
        notice: `Loaded built-in sample: ${rec.name}. Upload your own WAV/MP3 anytime.`,
      });
    },
    [stopPlayback]
  );

  const uploadAudioFile = useCallback(
    async (file: File): Promise<boolean> => {
      stopPlayback();
      setUploadStatus({ loading: true, error: null, notice: null });
      try {
        const decoded = await decodeAudioFile(file);
        setRecording(decoded);
        setChannelMode('mono');
        setSelection([0, decoded.duration]);
        setPlaybackTimeSec(0);
        // Ensure filter cutoffs stay safely below Nyquist for the uploaded sample rate
        const nyq = decoded.sampleRate / 2;
        setFilterConfig((prev) => ({
          ...prev,
          cutoffHz: Math.min(prev.cutoffHz, Math.round(nyq * 0.6)),
          highCutoffHz: Math.min(prev.highCutoffHz, Math.round(nyq * 0.7)),
          lowCutoffHz: Math.min(prev.lowCutoffHz, Math.round(nyq * 0.3)),
          notchHz: Math.min(prev.notchHz, Math.round(nyq * 0.5)),
        }));
        setUploadStatus({
          loading: false,
          error: null,
          notice: decoded.wasTruncated
            ? `Decoded "${decoded.name}" (truncated to 180 seconds for browser memory safety).`
            : `Decoded "${decoded.name}" (${decoded.sampleRate.toLocaleString()} Hz, ${decoded.numChannels === 2 ? 'stereo' : 'mono'}).`,
        });
        return true;
      } catch (err) {
        setUploadStatus({
          loading: false,
          error: err instanceof Error ? err.message : 'Failed to decode audio file.',
          notice: null,
        });
        return false;
      }
    },
    [stopPlayback]
  );

  const uploadSecondaryAudioFile = useCallback(async (file: File): Promise<boolean> => {
    setUploadStatus({ loading: true, error: null, notice: null });
    try {
      const decoded = await decodeAudioFile(file);
      setSecondaryRecording(decoded);
      setUploadStatus({
        loading: false,
        error: null,
        notice: `Loaded second recording "${decoded.name}" for cross-correlation.`,
      });
      return true;
    } catch (err) {
      setUploadStatus({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to decode second audio file.',
        notice: null,
      });
      return false;
    }
  }, []);

  const clearSecondaryAudio = useCallback(() => {
    setSecondaryRecording(null);
  }, []);

  const updateNoiseConfig = useCallback((patch: Partial<AudioNoiseConfig>) => {
    setNoiseConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateFilterConfig = useCallback((patch: Partial<AudioFilterConfig>) => {
    setFilterConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const activeSamples = useMemo(
    () => extractChannel(recording.left, recording.right, channelMode),
    [recording.left, recording.right, channelMode]
  );

  const mixedAudio = useMemo(
    () => mixAudioNoise(activeSamples, recording.sampleRate, noiseConfig),
    [activeSamples, recording.sampleRate, noiseConfig]
  );

  const filterRun = useMemo(
    () => applyAudioFilter(mixedAudio.noisy, recording.sampleRate, filterConfig),
    [mixedAudio.noisy, recording.sampleRate, filterConfig]
  );

  const filteredAudio = filterRun.output;
  const filterValidation = filterRun.validation;

  const comparisonMetrics = useMemo(
    () => computeAudioComparisonMetrics(activeSamples, mixedAudio.noise, filteredAudio),
    [activeSamples, mixedAudio.noise, filteredAudio]
  );

  const getTrackSamples = useCallback(
    (track: TrackKey): Float32Array => {
      if (track === 'noisy') return mixedAudio.noisy;
      if (track === 'filtered') return filteredAudio;
      return activeSamples;
    },
    [activeSamples, mixedAudio.noisy, filteredAudio]
  );

  const startTrackAt = useCallback(
    async (track: TrackKey, offsetSec: number, endSec: number) => {
      stopPlayback();
      const samples = getTrackSamples(track);
      if (samples.length === 0) return;

      const ctx = getAudioContext();
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // ignore autoplay block in headless env
        }
      }

      const safeOffset = Math.max(0, Math.min(recording.duration - 0.01, offsetSec));
      const safeDur = Math.max(0.01, Math.min(recording.duration - safeOffset, endSec - safeOffset));

      const buf = createAudioBufferFromSamples(samples, recording.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const gain = ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(ctx.destination);

      sourceRef.current = src;
      gainRef.current = gain;
      startCtxTimeRef.current = ctx.currentTime;
      startOffsetRef.current = safeOffset;
      activeEndRef.current = safeOffset + safeDur;

      setPlayingTrack(track);
      setPlaybackTimeSec(safeOffset);

      src.onended = () => {
        if (sourceRef.current === src) {
          stopPlayback();
          setPlaybackTimeSec(0);
        }
      };

      try {
        src.start(0, safeOffset, safeDur);
      } catch {
        stopPlayback();
        return;
      }

      const tick = () => {
        if (!sourceRef.current) return;
        const elapsed = ctx.currentTime - startCtxTimeRef.current;
        const pos = Math.min(activeEndRef.current, startOffsetRef.current + elapsed);
        setPlaybackTimeSec(pos);
        if (pos < activeEndRef.current) {
          rafRef.current = requestAnimationFrame(tick);
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [getTrackSamples, recording.duration, recording.sampleRate, stopPlayback, volume]
  );

  const togglePlayTrack = useCallback(
    (track: TrackKey, fromSelection = false) => {
      if (playingTrack === track && !fromSelection) {
        stopPlayback();
        return;
      }
      if (fromSelection) {
        void startTrackAt(track, selection[0], selection[1]);
      } else {
        const resumeAt =
          playbackTimeSec >= recording.duration - 0.05 ? 0 : playbackTimeSec;
        void startTrackAt(track, resumeAt, recording.duration);
      }
    },
    [playingTrack, stopPlayback, startTrackAt, selection, playbackTimeSec, recording.duration]
  );

  const seekPlayback = useCallback(
    (timeSec: number, track?: TrackKey) => {
      const clamped = Math.max(0, Math.min(recording.duration, timeSec));
      setPlaybackTimeSec(clamped);
      if (track && playingTrack === track) {
        void startTrackAt(track, clamped, recording.duration);
      }
    },
    [playingTrack, recording.duration, startTrackAt]
  );

  const value: AudioLabContextValue = {
    recording,
    secondaryRecording,
    channelMode,
    setChannelMode,
    selection,
    setSelection,
    activeSamples,
    uploadStatus,
    loadDemo,
    uploadAudioFile,
    uploadSecondaryAudioFile,
    clearSecondaryAudio,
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
    volume,
    setVolume,
    togglePlayTrack,
    stopPlayback,
    seekPlayback,
    exp1Snapshot,
    setExp1Snapshot,
    exp2Snapshot,
    setExp2Snapshot,
    exp3Snapshot,
    setExp3Snapshot,
    exp4Snapshot,
    setExp4Snapshot,
  };

  return <AudioLabContext.Provider value={value}>{children}</AudioLabContext.Provider>;
};

export function useAudioLab(): AudioLabContextValue {
  const ctx = useContext(AudioLabContext);
  if (!ctx) throw new Error('useAudioLab must be used inside AudioLabProvider');
  return ctx;
}
