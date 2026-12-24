import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { SIGNAL_COLORS } from './signalColors';

export interface WaveformSeries {
  label: string;
  samples: Float32Array;
  color: string;
  opacity?: number;
}

interface WaveformWorkbenchChartProps {
  title: string;
  sampleRate: number;
  series: WaveformSeries[];
  selection: [number, number];
  onSelectionChange?: (range: [number, number]) => void;
  playbackTimeSec?: number | null;
  height?: number;
  allowZoom?: boolean;
  testId?: string;
}

/**
 * Interactive high-DPI Canvas waveform visualizer supporting:
 * - Zoom in / zoom out / zoom to selected interval / reset
 * - Click-and-drag time-interval selection
 * - Discrete sample stem + dot rendering when zoomed in (< 180 visible samples)
 * - Hover crosshair reporting exact time (s), sample index n, and amplitudes
 */
export const WaveformWorkbenchChart: React.FC<WaveformWorkbenchChartProps> = ({
  title,
  sampleRate,
  series,
  selection,
  onSelectionChange,
  playbackTimeSec = null,
  height = 250,
  allowZoom = true,
  testId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(720);

  const primary = series[0]?.samples ?? new Float32Array(0);
  const totalSamples = primary.length;
  const totalDuration = totalSamples / Math.max(1, sampleRate);

  const [viewRange, setViewRange] = useState<[number, number]>([0, totalDuration]);
  const [dragStartSec, setDragStartSec] = useState<number | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    px: number;
    timeSec: number;
    sampleIdx: number;
    values: { label: string; color: string; val: number }[];
  } | null>(null);

  // Reset zoom when recording changes length / duration significantly
  useEffect(() => {
    setViewRange([0, totalDuration]);
  }, [totalDuration]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 180) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padLeft = 52;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 32;
  const plotW = Math.max(60, width - padLeft - padRight);
  const plotH = Math.max(60, height - padTop - padBottom);

  const [vStart, vEnd] = useMemo(() => {
    const s = Math.max(0, Math.min(viewRange[0], totalDuration));
    const e = Math.max(s + 1 / Math.max(1, sampleRate), Math.min(viewRange[1], totalDuration));
    return [s, e];
  }, [viewRange, totalDuration, sampleRate]);

  const visibleSamplesCount = Math.max(1, Math.floor((vEnd - vStart) * sampleRate));

  // Compute y scale across visible range for clean headroom
  const yPeak = useMemo(() => {
    if (totalSamples === 0) return 1;
    const iStart = Math.max(0, Math.floor(vStart * sampleRate));
    const iEnd = Math.min(totalSamples, Math.ceil(vEnd * sampleRate));
    const step = Math.max(1, Math.floor((iEnd - iStart) / 2000));
    let peak = 0.05;
    for (const s of series) {
      for (let i = iStart; i < iEnd && i < s.samples.length; i += step) {
        const a = Math.abs(s.samples[i]);
        if (a > peak) peak = a;
      }
    }
    return Math.min(1.5, peak * 1.15);
  }, [series, vStart, vEnd, sampleRate, totalSamples]);

  // Draw crisp canvas waveform
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    const isDark = document.documentElement.classList.contains('dark');

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = isDark ? '#111827' : '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const toX = (t: number) => padLeft + ((t - vStart) / Math.max(1e-9, vEnd - vStart)) * plotW;
    const toY = (amp: number) => padTop + plotH / 2 - (amp / yPeak) * (plotH / 2);

    // Selection highlight band
    if (selection[1] > selection[0]) {
      const sx0 = Math.max(padLeft, toX(selection[0]));
      const sx1 = Math.min(width - padRight, toX(selection[1]));
      if (sx1 > sx0 && (selection[0] > 0.01 || selection[1] < totalDuration - 0.01)) {
        ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.10)';
        ctx.fillRect(sx0, padTop, sx1 - sx0, plotH);
        ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.55)' : 'rgba(2, 132, 199, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx0, padTop);
        ctx.lineTo(sx0, padTop + plotH);
        ctx.moveTo(sx1, padTop);
        ctx.lineTo(sx1, padTop + plotH);
        ctx.stroke();
      }
    }

    // Grid lines
    ctx.strokeStyle = isDark ? '#1E293B' : '#F1F5F9';
    ctx.lineWidth = 1;
    const yTicks = [-yPeak, -yPeak * 0.5, 0, yPeak * 0.5, yPeak];
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (const yt of yTicks) {
      const py = toY(yt);
      ctx.beginPath();
      ctx.moveTo(padLeft, py);
      ctx.lineTo(width - padRight, py);
      ctx.stroke();
      if (Math.abs(yt) > 1e-6 || yt === 0) {
        ctx.fillText(yt.toFixed(2), padLeft - 6, py);
      }
    }

    // X ticks
    const numXTicks = Math.min(7, Math.max(4, Math.floor(plotW / 100)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = 0; i < numXTicks; i++) {
      const t = vStart + (i / (numXTicks - 1)) * (vEnd - vStart);
      const px = toX(t);
      ctx.beginPath();
      ctx.moveTo(px, padTop);
      ctx.lineTo(px, padTop + plotH);
      ctx.stroke();
      const label = vEnd - vStart < 0.05 ? `${(t * 1000).toFixed(2)}ms` : `${t.toFixed(vEnd - vStart < 0.5 ? 3 : 2)}s`;
      ctx.fillText(label, px, padTop + plotH + 6);
    }

    // Zero baseline
    const y0 = toY(0);
    ctx.strokeStyle = isDark ? '#475569' : '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(padLeft, y0);
    ctx.lineTo(width - padRight, y0);
    ctx.stroke();

    // Plot border
    ctx.strokeStyle = isDark ? '#334155' : '#E2E8F0';
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    // Clip to plot area for waveforms
    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotW, plotH);
    ctx.clip();

    const iStart = Math.max(0, Math.floor(vStart * sampleRate));
    const iEnd = Math.min(totalSamples, Math.ceil(vEnd * sampleRate));
    const count = iEnd - iStart;

    for (const s of series) {
      if (s.samples.length === 0 || count <= 0) continue;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.globalAlpha = s.opacity ?? 0.9;

      if (count <= 160) {
        // Discrete sample-level inspection: stems + line + dots
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        for (let i = iStart; i < iEnd && i < s.samples.length; i++) {
          const px = toX(i / sampleRate);
          const py = toY(s.samples[i]);
          ctx.moveTo(px, y0);
          ctx.lineTo(px, py);
        }
        ctx.stroke();

        ctx.beginPath();
        for (let i = iStart; i < iEnd && i < s.samples.length; i++) {
          const px = toX(i / sampleRate);
          const py = toY(s.samples[i]);
          ctx.moveTo(px + 2.4, py);
          ctx.arc(px, py, 2.4, 0, Math.PI * 2);
        }
        ctx.fill();
      } else if (count <= plotW * 2) {
        // Crisp polyline
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (let i = iStart; i < iEnd && i < s.samples.length; i++) {
          const px = toX(i / sampleRate);
          const py = toY(s.samples[i]);
          if (i === iStart) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      } else {
        // Min-max peak envelope per pixel column (fast & never hides transients)
        const samplesPerPx = count / plotW;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let p = 0; p < plotW; p++) {
          const b0 = iStart + Math.floor(p * samplesPerPx);
          const b1 = Math.min(iEnd, Math.max(b0 + 1, iStart + Math.floor((p + 1) * samplesPerPx)));
          let minV = Infinity;
          let maxV = -Infinity;
          for (let i = b0; i < b1 && i < s.samples.length; i++) {
            const v = s.samples[i];
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
          if (minV <= maxV) {
            const px = padLeft + p + 0.5;
            ctx.moveTo(px, toY(maxV));
            ctx.lineTo(px, toY(minV));
          }
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Playback cursor
    if (playbackTimeSec !== null && playbackTimeSec >= vStart && playbackTimeSec <= vEnd) {
      const cx = toX(playbackTimeSec);
      ctx.strokeStyle = SIGNAL_COLORS.noise;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + plotH);
      ctx.stroke();
    }

    // Hover crosshair
    if (hoverInfo) {
      ctx.strokeStyle = isDark ? '#94A3B8' : '#64748B';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hoverInfo.px, padTop);
      ctx.lineTo(hoverInfo.px, padTop + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();

    // Axis title
    ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
    ctx.font = '11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(
      count <= 160 ? `Time (s) — Sample-level view (${count} discrete samples)` : 'Time (s)',
      padLeft + plotW / 2,
      height - 2
    );
  }, [width, height, plotW, plotH, vStart, vEnd, yPeak, series, selection, playbackTimeSec, hoverInfo, sampleRate, totalSamples, totalDuration]);

  const clientXToTime = (clientX: number, target: HTMLCanvasElement) => {
    const rect = target.getBoundingClientRect();
    const relX = Math.max(padLeft, Math.min(width - padRight, clientX - rect.left));
    const frac = (relX - padLeft) / plotW;
    return { px: relX, timeSec: vStart + frac * (vEnd - vStart) };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onSelectionChange) return;
    const { timeSec } = clientXToTime(e.clientX, e.currentTarget);
    setDragStartSec(timeSec);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { px, timeSec } = clientXToTime(e.clientX, e.currentTarget);
    const sampleIdx = Math.max(0, Math.min(totalSamples - 1, Math.round(timeSec * sampleRate)));
    setHoverInfo({
      px,
      timeSec,
      sampleIdx,
      values: series.map((s) => ({
        label: s.label,
        color: s.color,
        val: s.samples[sampleIdx] ?? 0,
      })),
    });

    if (dragStartSec !== null && onSelectionChange) {
      const a = Math.min(dragStartSec, timeSec);
      const b = Math.max(dragStartSec, timeSec);
      if (b - a > 0.005) {
        onSelectionChange([Math.max(0, a), Math.min(totalDuration, b)]);
      }
    }
  };

  const handlePointerUp = () => {
    setDragStartSec(null);
  };

  const zoomBy = (factor: number) => {
    const center = 0.5 * (vStart + vEnd);
    const halfSpan = Math.max(0.003, Math.min(totalDuration / 2, ((vEnd - vStart) * factor) / 2));
    const nextS = Math.max(0, center - halfSpan);
    const nextE = Math.min(totalDuration, nextS + halfSpan * 2);
    setViewRange([Math.max(0, nextE - halfSpan * 2), nextE]);
  };

  const zoomToSelection = () => {
    if (selection[1] - selection[0] > 0.002) {
      setViewRange([selection[0], selection[1]]);
    }
  };

  const zoomToSampleLevel = () => {
    const center = 0.5 * (vStart + vEnd);
    const span = Math.min(totalDuration, 100 / Math.max(1, sampleRate));
    const s = Math.max(0, center - span / 2);
    setViewRange([s, Math.min(totalDuration, s + span)]);
  };

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/70">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{title}</h3>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              View: {vStart.toFixed(3)}s – {vEnd.toFixed(3)}s ({visibleSamplesCount.toLocaleString()} samples)
            </span>
            {series.map((s) => (
              <span key={s.label} className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="inline-block w-2.5 h-0.5 rounded" style={{ backgroundColor: s.color }} />
                {s.label}
              </span>
            ))}
          </div>
        </div>

        {allowZoom && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => zoomBy(0.5)}
              aria-label="Zoom in waveform"
              title="Zoom in"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => zoomBy(2)}
              aria-label="Zoom out waveform"
              title="Zoom out"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={zoomToSelection}
              aria-label="Zoom to selected interval"
              title="Zoom to selection"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={zoomToSampleLevel}
              aria-label="Inspect individual samples"
              title="Sample-level zoom (100 samples)"
              className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1">
                <Minimize2 className="w-3 h-3" aria-hidden="true" />
                Samples
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewRange([0, totalDuration]);
                onSelectionChange?.([0, totalDuration]);
              }}
              aria-label="Reset waveform zoom and selection"
              title="Reset view"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div className="relative select-none" style={{ height }}>
        <canvas
          ref={canvasRef}
          className="block w-full h-full cursor-crosshair touch-none"
          style={{ width, height }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            setHoverInfo(null);
            setDragStartSec(null);
          }}
        />

        {hoverInfo && (
          <div
            className="pointer-events-none absolute top-2 z-10 rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-2.5 py-1.5 shadow-sm text-[11px] font-mono tabular-nums"
            style={{
              left:
                hoverInfo.px > width * 0.65
                  ? Math.max(padLeft + 4, hoverInfo.px - 190)
                  : Math.min(width - 194, hoverInfo.px + 10),
            }}
          >
            <div className="text-slate-500 dark:text-slate-400">
              t = {hoverInfo.timeSec.toFixed(4)} s · n = {hoverInfo.sampleIdx.toLocaleString()}
            </div>
            {hoverInfo.values.map((v) => (
              <div key={v.label} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                  <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: v.color }} />
                  {v.label}
                </span>
                <span className="font-semibold text-slate-900 dark:text-white">{v.val.toFixed(4)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
