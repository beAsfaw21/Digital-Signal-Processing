import React, { useEffect, useRef, useState } from 'react';
import { SpectrogramResult } from '../dsp/audioMath';

/** Perceptually smooth Viridis-inspired scientific color ramp (0..1 -> [r, g, b]). */
function spectrogramColor(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  const stops: [number, [number, number, number]][] = [
    [0.0, [13, 20, 42]],
    [0.25, [37, 68, 128]],
    [0.5, [22, 138, 148]],
    [0.75, [118, 198, 92]],
    [1.0, [252, 231, 68]],
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (x >= t0 && x <= t1) {
      const u = (x - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + u * (c1[0] - c0[0])),
        Math.round(c0[1] + u * (c1[1] - c0[1])),
        Math.round(c0[2] + u * (c1[2] - c0[2])),
      ];
    }
  }
  return [252, 231, 68];
}

export const SpectrogramCanvas: React.FC<{
  title: string;
  subtitle?: string;
  spectrogram: SpectrogramResult;
  height?: number;
  maxDisplayHz?: number;
  testId?: string;
}> = ({ title, subtitle, spectrogram, height = 220, maxDisplayHz, testId }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(540);
  const [probe, setProbe] = useState<{
    px: number;
    py: number;
    t: number;
    f: number;
    db: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 140) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padLeft = 52;
  const padRight = 56; // space for dB color bar
  const padTop = 12;
  const padBottom = 30;
  const plotW = Math.max(60, width - padLeft - padRight);
  const plotH = Math.max(60, height - padTop - padBottom);

  const nyquist = spectrogram.freqs[spectrogram.freqs.length - 1] ?? 1;
  const fMax = maxDisplayHz ? Math.min(nyquist, maxDisplayHz) : nyquist;
  const tMin = spectrogram.times[0] ?? 0;
  const tMax = spectrogram.times[spectrogram.times.length - 1] ?? 1;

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
    ctx.fillStyle = isDark ? '#111827' : '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const { numTimes, numFreqs, dataDb, minDb, maxDb, freqs } = spectrogram;
    const spanDb = Math.max(1, maxDb - minDb);

    // Build offscreen bitmap for sharp, fast spectrogram rendering
    const maxFreqIdx = Math.max(
      1,
      freqs.findIndex((f) => f >= fMax) === -1 ? numFreqs - 1 : freqs.findIndex((f) => f >= fMax)
    );
    const offW = Math.max(1, numTimes);
    const offH = Math.max(1, maxFreqIdx + 1);
    const off = document.createElement('canvas');
    off.width = offW;
    off.height = offH;
    const offCtx = off.getContext('2d');
    if (offCtx) {
      const img = offCtx.createImageData(offW, offH);
      for (let t = 0; t < offW; t++) {
        for (let f = 0; f < offH; f++) {
          const db = dataDb[t * numFreqs + f];
          const norm = (db - minDb) / spanDb;
          const [r, g, b] = spectrogramColor(norm);
          const row = offH - 1 - f; // high freq at top
          const idx = (row * offW + t) * 4;
          img.data[idx] = r;
          img.data[idx + 1] = g;
          img.data[idx + 2] = b;
          img.data[idx + 3] = 255;
        }
      }
      offCtx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(off, padLeft, padTop, plotW, plotH);
    }

    // Plot border
    ctx.strokeStyle = isDark ? '#334155' : '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    // Frequency ticks (Y axis)
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const yTicks = 5;
    for (let i = 0; i < yTicks; i++) {
      const frac = i / (yTicks - 1);
      const hz = frac * fMax;
      const py = padTop + plotH - frac * plotH;
      const label = hz >= 1000 ? `${(hz / 1000).toFixed(1)}k` : hz.toFixed(0);
      ctx.fillText(label, padLeft - 6, py);
    }

    // Time ticks (X axis)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const xTicks = 5;
    for (let i = 0; i < xTicks; i++) {
      const frac = i / (xTicks - 1);
      const t = tMin + frac * Math.max(1e-6, tMax - tMin);
      const px = padLeft + frac * plotW;
      ctx.fillText(`${t.toFixed(2)}s`, px, padTop + plotH + 6);
    }

    // Colorbar legend on right
    const barX = padLeft + plotW + 10;
    const barW = 10;
    for (let y = 0; y < plotH; y++) {
      const norm = 1 - y / Math.max(1, plotH - 1);
      const [r, g, b] = spectrogramColor(norm);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(barX, padTop + y, barW, 1.5);
    }
    ctx.strokeStyle = isDark ? '#475569' : '#CBD5E1';
    ctx.strokeRect(barX, padTop, barW, plotH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
    ctx.fillText(`${maxDb.toFixed(0)}`, barX + barW + 4, padTop);
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${minDb.toFixed(0)}`, barX + barW + 4, padTop + plotH);
    ctx.textBaseline = 'middle';
    ctx.fillText('dB', barX + barW + 4, padTop + plotH / 2);

    // Axis title
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = '10px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Time (s) · Freq (Hz)', padLeft + plotW / 2, height - 2);
  }, [width, height, plotW, plotH, spectrogram, fMax, tMin, tMax]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = e.clientX - rect.left;
    const ry = e.clientY - rect.top;
    if (rx < padLeft || rx > padLeft + plotW || ry < padTop || ry > padTop + plotH) {
      setProbe(null);
      return;
    }
    const u = (rx - padLeft) / plotW;
    const v = 1 - (ry - padTop) / plotH;
    const tIdx = Math.max(0, Math.min(spectrogram.numTimes - 1, Math.round(u * (spectrogram.numTimes - 1))));
    const targetF = v * fMax;
    const fIdx = Math.max(
      0,
      Math.min(spectrogram.numFreqs - 1, Math.round((targetF / Math.max(1, nyquist)) * (spectrogram.numFreqs - 1)))
    );
    const db = spectrogram.dataDb[tIdx * spectrogram.numFreqs + fIdx];
    setProbe({
      px: rx,
      py: ry,
      t: spectrogram.times[tIdx] ?? 0,
      f: spectrogram.freqs[fIdx] ?? 0,
      db: Number.isFinite(db) ? db : -100,
    });
  };

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
    >
      <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800/70">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{title}</h3>
        <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate mt-0.5">
          {subtitle ? `${subtitle} · ` : ''}NFFT {spectrogram.windowSize} · {spectrogram.windowType}
        </p>
      </div>

      <div className="relative select-none" style={{ height }}>
        <canvas
          ref={canvasRef}
          className="block w-full h-full cursor-crosshair"
          style={{ width, height }}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setProbe(null)}
        />
        {probe && (
          <div
            className="pointer-events-none absolute top-2 z-10 rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-2 py-1 text-[10px] font-mono tabular-nums text-slate-800 dark:text-slate-100 shadow-sm"
            style={{
              left: probe.px > width * 0.6 ? Math.max(padLeft, probe.px - 150) : Math.min(width - 155, probe.px + 10),
            }}
          >
            {probe.t.toFixed(2)}s · {probe.f.toFixed(0)} Hz · {probe.db.toFixed(1)} dB/Hz
          </div>
        )}
      </div>
    </div>
  );
};
