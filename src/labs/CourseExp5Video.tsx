import React, { useMemo, useRef, useState } from 'react';
import { AlertCircle, Film, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { SignalChart } from '../components/SignalChart';
import { ColabCodePanel, MetricTile, SliderControl } from '../components/LabUI';
import { ExperimentGuide } from '../components/ExperimentGuide';
import { SIGNAL_COLORS } from '../components/signalColors';
import {
  analyzeBrightnessSequence,
  computeFrameLuminance,
  generateSyntheticBrightness,
  type SyntheticVideoPreset,
} from '../dsp/videoMath';
import { EXP5_VIDEO_COLAB_CODE } from '../dsp/colabSnippets';

const DEFAULTS = {
  preset: 'lamp-flicker' as SyntheticVideoPreset,
  noiseVar: 64, // std dev = 8 brightness levels (0-255 scale)
  maxLag: 40,
  norm: 'normalized' as 'normalized' | 'biased',
  seed: 9,
};

const MAX_EXTRACTED_FRAMES = 120;

export const CourseExp5Video: React.FC = () => {
  const [sourceMode, setSourceMode] = useState<'synthetic' | 'upload'>('synthetic');
  const [preset, setPreset] = useState<SyntheticVideoPreset>(DEFAULTS.preset);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [uploadedSeq, setUploadedSeq] = useState<number[] | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [noiseVar, setNoiseVar] = useState(DEFAULTS.noiseVar);
  const [maxLag, setMaxLag] = useState(DEFAULTS.maxLag);
  const [norm, setNorm] = useState<'normalized' | 'biased'>(DEFAULTS.norm);
  const [seed, setSeed] = useState(DEFAULTS.seed);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleVideoUpload = async (file: File) => {
    setErrorMsg(null);
    setExtracting(true);
    setExtractProgress(0);

    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    try {
      await new Promise<void>((resolve, reject) => {
        const timeoutId = window.setTimeout(() => {
          reject(new Error('Timed out while reading video metadata.'));
        }, 8000);
        video.onloadedmetadata = () => {
          window.clearTimeout(timeoutId);
          resolve();
        };
        video.onerror = () => {
          window.clearTimeout(timeoutId);
          reject(new Error('Unsupported or corrupted video file. Try a short MP4 or WebM clip.'));
        };
      });

      const duration = video.duration;
      if (!Number.isFinite(duration) || duration < 0.5) {
        throw new Error('Video is too short (minimum 0.5 seconds required for brightness analysis).');
      }

      const canvas = document.createElement('canvas');
      const targetW = 96;
      const aspect = video.videoHeight > 0 && video.videoWidth > 0 ? video.videoHeight / video.videoWidth : 0.75;
      const targetH = Math.max(16, Math.round(targetW * aspect));
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Unable to initialize canvas context for frame brightness extraction.');
      }

      // Extract up to 120 evenly spaced frames across the clip (capped at 10 s for speed)
      const usableDuration = Math.min(duration, 10);
      const targetFrames = Math.min(MAX_EXTRACTED_FRAMES, Math.max(24, Math.floor(usableDuration * 15)));
      const brightness: number[] = [];

      for (let i = 0; i < targetFrames; i++) {
        const t = (i / Math.max(1, targetFrames - 1)) * Math.max(0.05, usableDuration - 0.05);
        await new Promise<void>((resolve, reject) => {
          const onSeeked = () => {
            video.removeEventListener('seeked', onSeeked);
            video.removeEventListener('error', onErr);
            resolve();
          };
          const onErr = () => {
            video.removeEventListener('seeked', onSeeked);
            video.removeEventListener('error', onErr);
            reject(new Error(`Failed to decode video frame at t = ${t.toFixed(2)} s.`));
          };
          video.addEventListener('seeked', onSeeked);
          video.addEventListener('error', onErr);
          video.currentTime = t;
        });

        ctx.drawImage(video, 0, 0, targetW, targetH);
        const frameData = ctx.getImageData(0, 0, targetW, targetH).data;
        brightness.push(computeFrameLuminance(frameData));
        setExtractProgress(Math.round(((i + 1) / targetFrames) * 100));
      }

      if (brightness.length < 16) {
        throw new Error('Too few readable frames extracted (minimum 16 frames required).');
      }

      setUploadedSeq(brightness);
      setUploadedName(file.name);
      setSourceMode('upload');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process uploaded video file.';
      setErrorMsg(msg);
    } finally {
      URL.revokeObjectURL(objectUrl);
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const activeSequence = useMemo(() => {
    if (sourceMode === 'upload' && uploadedSeq && uploadedSeq.length >= 16) {
      return uploadedSeq;
    }
    return generateSyntheticBrightness(preset, 120, seed);
  }, [sourceMode, uploadedSeq, preset, seed]);

  const safeMaxLag = Math.min(maxLag, Math.max(10, Math.floor(activeSequence.length / 2)));

  const analysis = useMemo(() => {
    return analyzeBrightnessSequence(activeSequence, noiseVar, safeMaxLag, seed + 300, norm);
  }, [activeSequence, noiseVar, safeMaxLag, seed, norm]);

  const handleReset = () => {
    setSourceMode('synthetic');
    setPreset(DEFAULTS.preset);
    setNoiseVar(DEFAULTS.noiseVar);
    setMaxLag(DEFAULTS.maxLag);
    setNorm(DEFAULTS.norm);
    setSeed(DEFAULTS.seed);
    setErrorMsg(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Experiment 5B · Video-Related Signal Analysis · Chapter 9 Sections 9.6–9.20
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Video Frame Brightness &amp; Temporal Autocorrelation
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Convert a short video into a 1D average frame-brightness sequence b[n] (0–255), measure
            its mean and unbiased variance, add random measurement noise, and study temporal
            structure using autocorrelation.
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
            <strong>Video processing error:</strong> {errorMsg} Showing your previous valid
            brightness sequence without zero-filling.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-6 items-start">
        <aside className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-5">
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Video Brightness Source
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setSourceMode('synthetic')}
                className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  sourceMode === 'synthetic'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sample Demo
              </button>
              <button
                type="button"
                onClick={() => {
                  if (uploadedSeq) {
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
                Local Video
              </button>
            </div>

            {sourceMode === 'synthetic' ? (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Synthetic scene preset
                </label>
                <select
                  aria-label="Synthetic video brightness preset"
                  value={preset}
                  onChange={(e) => setPreset(e.target.value as SyntheticVideoPreset)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="lamp-flicker">Lamp Flicker (20 frames)</option>
                  <option value="slow-drift">Gradual Lighting Drift</option>
                  <option value="steady-scene">Constant Illumination</option>
                </select>
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-2">
                <Film className="w-3.5 h-3.5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span className="truncate">{uploadedName ?? 'No video loaded yet'}</span>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleVideoUpload(file);
              }}
            />
            <button
              type="button"
              disabled={extracting}
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              {extracting ? `Extracting frames (${extractProgress}%)…` : 'Upload Short Video (MP4/WebM)'}
            </button>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Processed 100% locally in your browser using Y = 0.299R + 0.587G + 0.114B. No files
              leave your device.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <SliderControl
              id="exp5b-noisevar"
              label="Measurement noise var σ_w²"
              value={noiseVar}
              min={0}
              max={625}
              step={5}
              format={(v) => `${v.toFixed(0)} (σ=${Math.sqrt(v).toFixed(1)})`}
              onChange={setNoiseVar}
              helper="Simulated zero-mean Gaussian camera sensor noise."
            />
            <SliderControl
              id="exp5b-maxlag"
              label="Max frame lag k"
              value={safeMaxLag}
              min={10}
              max={60}
              step={5}
              unit="frames"
              onChange={setMaxLag}
            />
            <SliderControl
              id="exp5b-seed"
              label="Random seed"
              value={seed}
              min={1}
              max={100}
              step={1}
              onChange={setSeed}
            />

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Autocorrelation estimator
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
                {(['normalized', 'biased'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setNorm(opt)}
                    className={`py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      norm === opt
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {opt === 'normalized' ? 'Normalized ρ[k]' : 'Biased R̂[k]'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <p className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            <strong>Strict Chapter 9 scope:</strong> Uses frame-mean brightness only. No object
            recognition, optical flow, deep learning, or complex computer vision.
          </p>
        </aside>

        <div className="space-y-4 min-w-0">
          <SignalChart
            testId="exp5b-brightness-chart"
            title="Average Frame Brightness b[n] vs Frame Number"
            subtitle={`${activeSequence.length} frames · ${
              sourceMode === 'upload' && uploadedName ? uploadedName : `Synthetic (${preset})`
            } · 8-bit luminance scale (0–255)`}
            xLabel="Frame number n"
            yLabel="Mean brightness (0–255)"
            height={250}
            showZeroLine={false}
            series={[
              {
                id: 'noisy',
                label: 'Noisy b[n] + w[n]',
                x: analysis.frames,
                y: analysis.noisyBrightness,
                color: SIGNAL_COLORS.received,
                strokeWidth: 1.4,
                opacity: 0.9,
              },
              {
                id: 'clean',
                label: 'Original b[n]',
                x: analysis.frames,
                y: analysis.cleanBrightness,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.85,
              },
            ]}
          />

          <SignalChart
            testId="exp5b-autocorr-chart"
            title={
              norm === 'normalized'
                ? 'Normalized Autocorrelation ρ_b[k] of Mean-Removed Brightness'
                : 'Biased Autocorrelation R̂_b[k] of Mean-Removed Brightness'
            }
            subtitle={`Zero-lag R/ρ = ${analysis.zeroLagNoisy.toFixed(3)} · Mean removed before correlation`}
            xLabel="Frame lag k (frames)"
            yLabel={norm === 'normalized' ? 'ρ_b[k]' : 'R̂_b[k]'}
            height={250}
            series={[
              {
                id: 'ac-clean',
                label: 'Original sequence',
                x: analysis.lags,
                y: analysis.cleanAutocorr,
                color: SIGNAL_COLORS.transmitted,
                strokeWidth: 1.8,
              },
              {
                id: 'ac-noisy',
                label: 'With sensor noise',
                x: analysis.lags,
                y: analysis.noisyAutocorr,
                color: SIGNAL_COLORS.correlation,
                strokeWidth: 1.9,
              },
            ]}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <MetricTile
              label="Original Mean / Var"
              value={analysis.cleanStats.mean.toFixed(2)}
              sublabel={`s² = ${analysis.cleanStats.variance.toFixed(2)} (ddof = 1)`}
            />
            <MetricTile
              label="Noisy Mean / Var"
              value={analysis.noisyStats.mean.toFixed(2)}
              sublabel={`s² = ${analysis.noisyStats.variance.toFixed(2)} (σ = ${analysis.noisyStats.stdDev.toFixed(2)})`}
            />
            <MetricTile
              label="AC Brightness SNR"
              value={noiseVar === 0 ? '∞' : `${analysis.snrDb.toFixed(1)} dB`}
              sublabel={`Noise σ_w² = ${noiseVar.toFixed(0)}`}
            />
            <MetricTile
              label="Lag-1 Correlation"
              value={analysis.lag1Noisy.toFixed(3)}
              sublabel={`Clean: ${analysis.lag1Clean.toFixed(3)}`}
            />
          </div>

          <ExperimentGuide
            objective="Analyze a short video as a 1D discrete-time sequence of average frame brightness values b[n], quantify its statistics and noise sensitivity, and detect temporal structure via autocorrelation."
            theory="Each frame contributes one scalar luminance sample Y = 0.299R + 0.587G + 0.114B. Removing the DC mean before autocorrelation lets us examine temporal fluctuations around average scene brightness. Independent additive noise raises variance and pulls nonzero-lag correlation toward zero while inflating only lag k = 0 power."
            equation="b[n] = (1/P) Σ (0.299R + 0.587G + 0.114B)     |     y[n] = b[n] + w[n]     |     ρ_b[k] = R_b[k] / R_b[0]"
            equationCaption="P = pixels per sampled frame. Unbiased sample variance uses denominator (N − 1). No computer-vision algorithms are used."
            controlsDescription="Upload a short local video clip (MP4/WebM) or pick a synthetic brightness preset. Adjust simulated measurement noise variance σ_w², max lag, seed, and normalized vs biased autocorrelation."
            graphDescription="Top: frame-by-frame average brightness b[n] (blue) and noisy measurement y[n] (orange). Bottom: autocorrelation of mean-removed brightness before (blue) and after (purple) adding Gaussian measurement noise."
            expectedObservation="Periodic lighting flicker shows repeating peaks in autocorrelation (e.g., every 20 frames for the default lamp preset). Slow drift decays smoothly with lag. Raising noise variance increases total variance and lowers lag-1 correlation."
            actualResult={`N=${activeSequence.length} frames, seed=${seed} | Clean: μ̂=${analysis.cleanStats.mean.toFixed(2)}, s²=${analysis.cleanStats.variance.toFixed(2)} | Noisy: μ̂=${analysis.noisyStats.mean.toFixed(2)}, s²=${analysis.noisyStats.variance.toFixed(2)} | SNR=${noiseVar === 0 ? 'inf' : `${analysis.snrDb.toFixed(2)} dB`} | ρ[1]: clean=${analysis.lag1Clean.toFixed(3)}, noisy=${analysis.lag1Noisy.toFixed(3)}`}
            interpretation="Treating video brightness as a 1D random-signal measurement reveals temporal illumination structure using basic Chapter 9 tools. Limitations: spatially averaging a whole frame hides local motion inside the image and assumes stationary lighting across the short clip."
          />

          <ColabCodePanel title="Experiment 5B (Video Brightness Analysis)" code={EXP5_VIDEO_COLAB_CODE} />
        </div>
      </div>
    </div>
  );
};
