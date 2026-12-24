import React from 'react';
import { Download, Pause, Play, Repeat, Volume2 } from 'lucide-react';
import { TrackKey, useAudioLab } from '../context/AudioLabContext';
import { SIGNAL_COLORS } from './signalColors';
import { downloadWavFile } from '../audio/audioEngine';

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
}

const TRACK_META: Record<TrackKey, { title: string; subtitle: string; color: string }> = {
  original: {
    title: 'Original Audio',
    subtitle: 's[n] · Active channel',
    color: SIGNAL_COLORS.original,
  },
  noisy: {
    title: 'Noisy Audio',
    subtitle: 'r[n] = s[n] + w[n]',
    color: SIGNAL_COLORS.received,
  },
  filtered: {
    title: 'Filtered Audio',
    subtitle: 'ŷ[n] · Processed output',
    color: SIGNAL_COLORS.filtered,
  },
};

export const AudioPlayerCard: React.FC<{
  track: TrackKey;
  samples: Float32Array;
  downloadName?: string;
  compact?: boolean;
}> = ({ track, samples, downloadName, compact = false }) => {
  const {
    recording,
    selection,
    playingTrack,
    playbackTimeSec,
    volume,
    setVolume,
    togglePlayTrack,
    seekPlayback,
  } = useAudioLab();

  const meta = TRACK_META[track];
  const isPlaying = playingTrack === track;
  const dur = Math.max(0.01, recording.duration);
  const currentSec = isPlaying ? playbackTimeSec : 0;
  const progressPct = Math.min(100, (currentSec / dur) * 100);
  const hasSelection = selection[1] - selection[0] < dur - 0.05 && selection[1] > selection[0] + 0.01;

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const t = parseFloat(e.target.value);
    seekPlayback(t, track);
  };

  const handleDownload = () => {
    const base = recording.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_') || 'audio';
    downloadWavFile(downloadName ?? `${base}_${track}.wav`, samples, recording.sampleRate);
  };

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: meta.color }}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {meta.title}
            </div>
            {!compact && (
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {meta.subtitle}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => togglePlayTrack(track, false)}
            aria-label={isPlaying ? `Pause ${meta.title}` : `Play ${meta.title}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            style={{ backgroundColor: meta.color }}
          >
            {isPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Play
              </>
            )}
          </button>

          {hasSelection && (
            <button
              type="button"
              onClick={() => togglePlayTrack(track, true)}
              aria-label={`Play selected interval of ${meta.title}`}
              title={`Play selection (${selection[0].toFixed(2)}s–${selection[1].toFixed(2)}s)`}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Selection</span>
            </button>
          )}

          {downloadName !== '' && (
            <button
              type="button"
              onClick={handleDownload}
              aria-label={`Download ${meta.title} as WAV`}
              title="Download WAV (preserves original sample rate)"
              className="inline-flex items-center justify-center p-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Scrub bar & time */}
      <div className="flex items-center gap-2.5">
        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 w-11 shrink-0">
          {formatTime(currentSec)}
        </span>
        <div className="relative flex-1 flex items-center">
          <input
            type="range"
            min={0}
            max={dur}
            step={0.01}
            value={Math.min(dur, currentSec)}
            onChange={handleScrub}
            aria-label={`${meta.title} playback position`}
            className="dsp-slider w-full"
            style={{
              background: `linear-gradient(to right, ${meta.color} ${progressPct}%, rgba(148,163,184,0.35) ${progressPct}%)`,
            }}
          />
        </div>
        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 w-11 text-right shrink-0">
          {formatTime(dur)}
        </span>

        {!compact && (
          <div className="hidden sm:flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-slate-800">
            <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(parseFloat(e.target.value))}
              aria-label="Master playback volume"
              className="dsp-slider w-16"
            />
          </div>
        )}
      </div>
    </div>
  );
};
