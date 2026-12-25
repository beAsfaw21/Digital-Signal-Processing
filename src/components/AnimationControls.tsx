import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  advanceProgress,
  clamp01,
  SPEED_LABELS,
  type PlaybackSpeed,
  type ViewMode,
} from '../dsp/animation';

export interface UsePlaybackAnimationOptions {
  /** Total nominal duration in seconds at normal speed (1.0x). */
  durationSec?: number;
  /** Change this key when core parameters change so animation resets cleanly. */
  resetKey?: string | number;
  /** Initial view mode; defaults to 'static' so completed graphs load ready to inspect. */
  defaultMode?: ViewMode;
}

export interface PlaybackAnimationState {
  mode: ViewMode;
  setMode: (mode: ViewMode) => void;
  isPlaying: boolean;
  progress: number;
  speed: PlaybackSpeed;
  setSpeed: (speed: PlaybackSpeed) => void;
  completed: boolean;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  reset: () => void;
  seek: (progress: number) => void;
}

export function usePlaybackAnimation({
  durationSec = 6,
  resetKey,
  defaultMode = 'static',
}: UsePlaybackAnimationOptions = {}): PlaybackAnimationState {
  const [mode, setModeState] = useState<ViewMode>(defaultMode);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(defaultMode === 'static' ? 1 : 0);
  const [speed, setSpeed] = useState<PlaybackSpeed>('normal');

  const speedRef = useRef<PlaybackSpeed>(speed);
  speedRef.current = speed;

  const durationRef = useRef(durationSec);
  durationRef.current = durationSec;

  const lastTsRef = useRef<number | null>(null);
  const progressRef = useRef<number>(progress);
  progressRef.current = progress;
  const prevResetKeyRef = useRef(resetKey);

  // Reset playback smoothly when experiment parameters change
  useEffect(() => {
    if (prevResetKeyRef.current === resetKey) return;
    prevResetKeyRef.current = resetKey;
    setIsPlaying(false);
    lastTsRef.current = null;
    const next = mode === 'static' ? 1 : 0;
    progressRef.current = next;
    setProgress(next);
  }, [resetKey, mode]);

  // Animation loop driven by requestAnimationFrame
  useEffect(() => {
    if (!isPlaying || mode !== 'animation') {
      lastTsRef.current = null;
      return;
    }

    let rafId = 0;
    const step = (ts: number) => {
      if (lastTsRef.current === null) {
        lastTsRef.current = ts;
      }
      const deltaSec = Math.min(0.1, Math.max(0, (ts - lastTsRef.current) / 1000));
      lastTsRef.current = ts;

      const res = advanceProgress(
        progressRef.current,
        deltaSec,
        durationRef.current,
        speedRef.current
      );
      progressRef.current = res.progress;
      setProgress(res.progress);

      if (res.completed) {
        setIsPlaying(false);
        lastTsRef.current = null;
        return;
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      lastTsRef.current = null;
    };
  }, [isPlaying, mode]);

  const setMode = useCallback((nextMode: ViewMode) => {
    setIsPlaying(false);
    lastTsRef.current = null;
    setModeState(nextMode);
    const next = nextMode === 'static' ? 1 : 0;
    progressRef.current = next;
    setProgress(next);
  }, []);

  const play = useCallback(() => {
    lastTsRef.current = null;
    setModeState('animation');
    if (progressRef.current >= 0.999) {
      progressRef.current = 0;
      setProgress(0);
    }
    setIsPlaying(true);
  }, []);

  const pause = useCallback(() => {
    setIsPlaying(false);
    lastTsRef.current = null;
  }, []);

  const togglePlay = useCallback(() => {
    if (mode === 'static') {
      lastTsRef.current = null;
      setModeState('animation');
      progressRef.current = 0;
      setProgress(0);
      setIsPlaying(true);
      return;
    }
    if (isPlaying) {
      setIsPlaying(false);
      lastTsRef.current = null;
      return;
    }
    if (progressRef.current >= 0.999) {
      progressRef.current = 0;
      setProgress(0);
    }
    lastTsRef.current = null;
    setIsPlaying(true);
  }, [mode, isPlaying]);

  const reset = useCallback(() => {
    setIsPlaying(false);
    lastTsRef.current = null;
    setModeState('animation');
    progressRef.current = 0;
    setProgress(0);
  }, []);

  const seek = useCallback((next: number) => {
    setIsPlaying(false);
    lastTsRef.current = null;
    setModeState('animation');
    const clamped = clamp01(next);
    progressRef.current = clamped;
    setProgress(clamped);
  }, []);

  return {
    mode,
    setMode,
    isPlaying,
    progress,
    speed,
    setSpeed,
    completed: mode === 'animation' && progress >= 0.999 && !isPlaying,
    play,
    pause,
    togglePlay,
    reset,
    seek,
  };
}

export interface AnimationControlsBarProps {
  mode: ViewMode;
  onModeChange: (mode: ViewMode) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onReset: () => void;
  speed: PlaybackSpeed;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  progress: number;
  onSeek: (progress: number) => void;
  positionLabel: string;
  helperText?: string;
  extraIndicator?: React.ReactNode;
  completed?: boolean;
  testIdPrefix?: string;
  speedLabels?: Record<PlaybackSpeed, string>;
  /** Override scrubber position in Static View (defaults to 1 = completed graph). */
  staticScrubberProgress?: number;
}

const SPEEDS: PlaybackSpeed[] = ['slow', 'normal', 'fast'];

export const AnimationControlsBar: React.FC<AnimationControlsBarProps> = ({
  mode,
  onModeChange,
  isPlaying,
  onTogglePlay,
  onReset,
  speed,
  onSpeedChange,
  progress,
  onSeek,
  positionLabel,
  helperText,
  extraIndicator,
  completed = false,
  testIdPrefix = 'anim',
  speedLabels = SPEED_LABELS,
  staticScrubberProgress = 1,
}) => {
  const effectiveProgress =
    mode === 'static' ? clamp01(staticScrubberProgress) : clamp01(progress);

  return (
    <div
      data-testid={`${testIdPrefix}-controls`}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-3.5 py-2.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Static / Animation View Toggle + Playback buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="radiogroup"
            aria-label="Graph view mode"
            className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70"
          >
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'static'}
              data-testid={`${testIdPrefix}-mode-static`}
              onClick={() => onModeChange('static')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-[5px] cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'static'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Static View
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'animation'}
              data-testid={`${testIdPrefix}-mode-animation`}
              onClick={() => onModeChange('animation')}
              className={`px-2.5 py-1 text-[11px] font-semibold rounded-[5px] cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'animation'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Animation View
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid={`${testIdPrefix}-play-btn`}
              onClick={onTogglePlay}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-sky-600 hover:bg-sky-700 text-white cursor-pointer transition-colors whitespace-nowrap"
              aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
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

            <button
              type="button"
              data-testid={`${testIdPrefix}-reset-btn`}
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              aria-label="Reset animation to start"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>

        {/* Right: Speed control + Position indicator */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="radiogroup"
            aria-label="Animation speed"
            className="inline-flex items-center p-0.5 rounded-md bg-slate-100 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70"
          >
            {SPEEDS.map((spd) => {
              const active = speed === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`${testIdPrefix}-speed-${spd}`}
                  onClick={() => onSpeedChange(spd)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-[5px] cursor-pointer transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {speedLabels[spd]}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200">
            {extraIndicator}
            <span data-testid={`${testIdPrefix}-position`} className="font-semibold">
              {positionLabel}
            </span>
            {mode === 'animation' && completed && (
              <span
                data-testid={`${testIdPrefix}-completed`}
                className="text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60"
              >
                Completed
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Slim interactive scrubber + optional brief hint */}
      <div className="flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(effectiveProgress * 1000)}
          onChange={(e) => onSeek(Number(e.target.value) / 1000)}
          aria-label="Animation position scrubber"
          data-testid={`${testIdPrefix}-scrubber`}
          className="w-full h-1.5 rounded-lg appearance-none bg-slate-200 dark:bg-slate-700 accent-sky-600 cursor-pointer"
        />
        {helperText && (
          <span className="hidden sm:inline text-[10px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {helperText}
          </span>
        )}
      </div>
    </div>
  );
};
