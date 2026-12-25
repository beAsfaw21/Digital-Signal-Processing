import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { visibleWindowIndices } from '../dsp/animation';

export interface ChartSeries {
  id: string;
  label: string;
  x: readonly number[];
  y: readonly (number | null)[];
  color: string;
  type?: 'line' | 'stem' | 'bar' | 'area';
  dashed?: boolean;
  strokeWidth?: number;
  opacity?: number;
  barWidth?: number;
  showPoints?: boolean;
}

export interface ChartMarker {
  x: number;
  label: string;
  color: string;
  dashed?: boolean;
}

export interface ChartCursor {
  x: number;
  label?: string;
  color?: string;
}

export interface SignalChartProps {
  title: string;
  subtitle?: string;
  xLabel: string;
  yLabel: string;
  series: ChartSeries[];
  markers?: ChartMarker[];
  cursor?: ChartCursor | null;
  yDomain?: [number, number];
  xDomain?: [number, number];
  height?: number;
  precision?: number;
  xUnit?: string;
  yUnit?: string;
  showZeroLine?: boolean;
  allowZoom?: boolean;
  onSeekX?: (x: number) => void;
  testId?: string;
}

function computeTicks(minVal: number, maxVal: number, targetTicks = 5): number[] {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return [0];
  const span = maxVal - minVal;
  if (Math.abs(span) < 1e-12) return [minVal];

  const desired = Math.max(3, Math.min(7, targetTicks));
  const rawStep = span / (desired - 1);
  const exponent = Math.floor(Math.log10(rawStep));
  const base = Math.pow(10, exponent);
  const candidates = [1, 2, 2.5, 5, 10].map((m) => m * base);

  let bestStep = candidates[0];
  let bestDiff = Infinity;
  let bestTicks: number[] = [];

  for (const step of candidates) {
    const start = Math.ceil(minVal / step - 1e-9) * step;
    const end = Math.floor(maxVal / step + 1e-9) * step;
    if (end < start) continue;
    const count = Math.round((end - start) / step) + 1;
    const diff = Math.abs(count - desired);
    if (count >= 3 && diff < bestDiff) {
      bestDiff = diff;
      bestStep = step;
      const list: number[] = [];
      for (let i = 0; i < count; i++) {
        const v = start + i * step;
        list.push(Math.abs(v) < step * 1e-6 ? 0 : v);
      }
      bestTicks = list;
    }
  }

  if (bestTicks.length >= 3) {
    return bestTicks;
  }

  const fallbackStep = rawStep;
  const fallback: number[] = [];
  for (let i = 0; i < desired; i++) {
    const v = minVal + i * fallbackStep;
    fallback.push(Math.abs(v) < Math.max(1e-12, bestStep * 1e-6) ? 0 : v);
  }
  return fallback;
}

function formatTick(val: number): string {
  const abs = Math.abs(val);
  if (abs === 0) return '0';
  if (abs >= 1000 || abs < 0.001) return val.toExponential(1);
  if (abs >= 100) return val.toFixed(0);
  if (abs >= 10) return val.toFixed(1).replace(/\.0$/, '');
  if (abs >= 1) return val.toFixed(2).replace(/\.?0+$/, '');
  return val.toFixed(3).replace(/\.?0+$/, '');
}

function decimateIndices(n: number, maxBuckets: number): number[] {
  if (n <= maxBuckets) {
    return Array.from({ length: n }, (_, i) => i);
  }
  const indices: number[] = [];
  const step = n / maxBuckets;
  for (let b = 0; b < maxBuckets; b++) {
    const idx = Math.min(n - 1, Math.floor(b * step));
    indices.push(idx);
  }
  if (indices[indices.length - 1] !== n - 1) indices.push(n - 1);
  return indices;
}

function isMonotonicIncreasing(arr: readonly number[]): boolean {
  if (arr.length <= 1) return true;
  const step = Math.max(1, Math.floor(arr.length / 24));
  for (let i = step; i < arr.length; i += step) {
    if (arr[i] < arr[i - step]) return false;
  }
  return arr[arr.length - 1] >= arr[0];
}

export const SignalChart: React.FC<SignalChartProps> = ({
  title,
  subtitle,
  xLabel,
  yLabel,
  series,
  markers = [],
  cursor = null,
  yDomain,
  xDomain,
  height = 240,
  precision = 3,
  xUnit = '',
  yUnit = '',
  showZeroLine = true,
  allowZoom = true,
  onSeekX,
  testId,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [zoomDomain, setZoomDomain] = useState<[number, number] | null>(null);
  const [dragState, setDragState] = useState<{ startPx: number; endPx: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 120) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padLeft = 56;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 38;
  const plotW = Math.max(40, width - padLeft - padRight);
  const plotH = Math.max(60, height - padTop - padBottom);

  const baseBounds = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const s of series) {
      for (let i = 0; i < s.x.length; i++) {
        const yv = s.y[i];
        if (yv === null || yv === undefined || !Number.isFinite(yv)) continue;
        const xv = s.x[i];
        if (!Number.isFinite(xv)) continue;
        if (xv < minX) minX = xv;
        if (xv > maxX) maxX = xv;
        if (yv < minY) minY = yv;
        if (yv > maxY) maxY = yv;
      }
    }

    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = 1;
    }
    if (!Number.isFinite(minY)) {
      minY = -1;
      maxY = 1;
    }

    if (showZeroLine) {
      if (minY > 0 && series.some((s) => s.type === 'bar' || s.type === 'stem')) minY = 0;
    }

    const spanX = Math.max(1e-9, maxX - minX);
    const spanY = Math.max(1e-9, maxY - minY);

    const finalX: [number, number] = xDomain
      ? [xDomain[0], xDomain[1]]
      : [minX, maxX === minX ? minX + 1 : maxX];
    const hasBars = series.some((s) => s.type === 'bar');
    const yPadTop = spanY * 0.12;
    const yPadBottom = hasBars && minY >= 0 ? 0 : spanY * 0.1;
    const finalY: [number, number] = yDomain
      ? [yDomain[0], yDomain[1]]
      : [minY - yPadBottom, maxY + yPadTop];

    if (finalY[1] - finalY[0] < 1e-9) {
      finalY[0] -= 0.5;
      finalY[1] += 0.5;
    }
    if (finalX[1] - finalX[0] < 1e-9) {
      finalX[0] -= 0.5;
      finalX[1] += 0.5;
    }

    if (!xDomain && hasBars) {
      finalX[0] -= spanX * 0.04;
      finalX[1] += spanX * 0.04;
    }

    return { xMin: finalX[0], xMax: finalX[1], yMin: finalY[0], yMax: finalY[1] };
  }, [series, xDomain, yDomain, showZeroLine]);

  // Clear stale zoom if the explicit full xDomain changes meaningfully
  const prevBaseXRef = useRef<[number, number] | null>(null);
  useEffect(() => {
    if (!xDomain) return;
    const prev = prevBaseXRef.current;
    prevBaseXRef.current = [xDomain[0], xDomain[1]];
    if (
      prev &&
      (Math.abs(prev[0] - xDomain[0]) > 1e-6 || Math.abs(prev[1] - xDomain[1]) > 1e-6)
    ) {
      setZoomDomain(null);
    }
  }, [xDomain]);

  const bounds = useMemo(() => {
    if (!zoomDomain) return baseBounds;
    const zMin = Math.max(baseBounds.xMin, Math.min(zoomDomain[0], zoomDomain[1]));
    const zMax = Math.min(baseBounds.xMax, Math.max(zoomDomain[0], zoomDomain[1]));
    const fullSpan = baseBounds.xMax - baseBounds.xMin;
    if (zMax - zMin < Math.max(1e-9, fullSpan * 0.005)) return baseBounds;
    return { ...baseBounds, xMin: zMin, xMax: zMax };
  }, [baseBounds, zoomDomain]);

  const isZoomed = zoomDomain !== null;

  const toPxX = (xv: number) =>
    padLeft + ((xv - bounds.xMin) / Math.max(1e-12, bounds.xMax - bounds.xMin)) * plotW;
  const toPxY = (yv: number) =>
    padTop + plotH - ((yv - bounds.yMin) / Math.max(1e-12, bounds.yMax - bounds.yMin)) * plotH;
  const pxToDataX = (px: number) =>
    bounds.xMin + ((px - padLeft) / plotW) * (bounds.xMax - bounds.xMin);

  const handleZoomIn = () => {
    const center = (bounds.xMin + bounds.xMax) / 2;
    const half = (bounds.xMax - bounds.xMin) * 0.3;
    const minSpan = (baseBounds.xMax - baseBounds.xMin) * 0.02;
    const clampedHalf = Math.max(half, minSpan / 2);
    setZoomDomain([
      Math.max(baseBounds.xMin, center - clampedHalf),
      Math.min(baseBounds.xMax, center + clampedHalf),
    ]);
  };

  const handleZoomOut = () => {
    if (!zoomDomain) return;
    const fullSpan = baseBounds.xMax - baseBounds.xMin;
    const center = (bounds.xMin + bounds.xMax) / 2;
    const half = (bounds.xMax - bounds.xMin) * 0.85;
    if (half * 2 >= fullSpan * 0.96) {
      setZoomDomain(null);
      return;
    }
    let nextMin = center - half;
    let nextMax = center + half;
    if (nextMin < baseBounds.xMin) {
      nextMax += baseBounds.xMin - nextMin;
      nextMin = baseBounds.xMin;
    }
    if (nextMax > baseBounds.xMax) {
      nextMin -= nextMax - baseBounds.xMax;
      nextMax = baseBounds.xMax;
    }
    setZoomDomain([Math.max(baseBounds.xMin, nextMin), Math.min(baseBounds.xMax, nextMax)]);
  };

  const handleResetZoom = () => setZoomDomain(null);

  const xTicks = useMemo(
    () => computeTicks(bounds.xMin, bounds.xMax, Math.min(7, Math.max(4, Math.floor(plotW / 80)))),
    [bounds.xMin, bounds.xMax, plotW]
  );
  const yTicks = useMemo(
    () => computeTicks(bounds.yMin, bounds.yMax, Math.min(6, Math.max(4, Math.floor(plotH / 42)))),
    [bounds.yMin, bounds.yMax, plotH]
  );

  const baselineY = useMemo(() => {
    const clamped = Math.max(bounds.yMin, Math.min(bounds.yMax, 0));
    return toPxY(clamped);
  }, [bounds.yMin, bounds.yMax, plotH]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    if (relX < padLeft || relX > width - padRight) return;
    if (!allowZoom && !onSeekX) return;
    const clampedPx = Math.max(padLeft, Math.min(width - padRight, relX));
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({ startPx: clampedPx, endPx: clampedPx });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    if (dragState) {
      const clampedPx = Math.max(padLeft, Math.min(width - padRight, relX));
      setDragState({ ...dragState, endPx: clampedPx });
      setHoverX(null);
      return;
    }
    if (relX < padLeft || relX > width - padRight) {
      setHoverX(null);
      return;
    }
    setHoverX(pxToDataX(relX));
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    const dist = Math.abs(dragState.endPx - dragState.startPx);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (allowZoom && dist >= 10) {
      const x1 = pxToDataX(Math.min(dragState.startPx, dragState.endPx));
      const x2 = pxToDataX(Math.max(dragState.startPx, dragState.endPx));
      setZoomDomain([x1, x2]);
    } else if (onSeekX && dist < 8) {
      onSeekX(pxToDataX(dragState.endPx));
    }
    setDragState(null);
  };

  const hoverReadout = useMemo(() => {
    if (hoverX === null || dragState || series.length === 0) return null;
    let primary = series.find((s) => s.x.length > 0);
    if (!primary || !primary.x.length) return null;
    for (const s of series) {
      if (s.x.length > primary.x.length) {
        primary = s;
      }
    }

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < primary.x.length; i++) {
      const d = Math.abs(primary.x[i] - hoverX);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const snapX = primary.x[bestIdx];
    const items = series.map((s) => {
      if (!s.x.length) {
        return { label: s.label, color: s.color, value: null as number | null };
      }
      const sMin = s.x[0];
      const sMax = s.x[s.x.length - 1];
      const avgStep = s.x.length > 1 ? Math.abs(sMax - sMin) / (s.x.length - 1) : 0;
      const tol = Math.max(1e-9, avgStep * 0.6);
      if (s.x.length < primary.x.length && (snapX < sMin - tol || snapX > sMax + tol)) {
        return { label: s.label, color: s.color, value: null as number | null };
      }
      let sIdx = bestIdx;
      if (s.x.length !== primary.x.length || s.x[bestIdx] !== snapX) {
        let minD = Infinity;
        for (let j = 0; j < s.x.length; j++) {
          const dj = Math.abs(s.x[j] - snapX);
          if (dj < minD) {
            minD = dj;
            sIdx = j;
          }
        }
      }
      const val = s.y[sIdx];
      return {
        label: s.label,
        color: s.color,
        value: val !== null && val !== undefined && Number.isFinite(val) ? val : null,
      };
    });

    return {
      x: snapX,
      pxX: toPxX(snapX),
      items,
    };
  }, [hoverX, dragState, series, bounds.xMin, bounds.xMax, plotW]);

  const reactId = React.useId();
  const clipId = `clip-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const cursorPx = cursor && Number.isFinite(cursor.x) ? toPxX(cursor.x) : null;
  const cursorVisible =
    cursorPx !== null && cursorPx >= padLeft - 1 && cursorPx <= width - padRight + 1;

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      data-zoomed={isZoomed ? 'true' : 'false'}
      className="flex flex-col rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
    >
      {/* Header, Zoom Controls & Compact Wrapped Legend */}
      <div className="px-4 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800/70 space-y-1.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-tight">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                {subtitle}
              </p>
            )}
          </div>

          {allowZoom && (
            <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-0.5 shrink-0">
              <button
                type="button"
                onClick={handleZoomIn}
                title="Zoom in horizontally (or drag across plot)"
                aria-label={`Zoom in ${title}`}
                data-testid={testId ? `${testId}-zoom-in` : undefined}
                className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={!isZoomed}
                title="Zoom out horizontally"
                aria-label={`Zoom out ${title}`}
                data-testid={testId ? `${testId}-zoom-out` : undefined}
                className="p-1 rounded text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              {isZoomed && (
                <button
                  type="button"
                  onClick={handleResetZoom}
                  title="Reset zoom (or double-click plot)"
                  aria-label={`Reset zoom ${title}`}
                  data-testid={testId ? `${testId}-zoom-reset` : undefined}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/60 cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          )}
        </div>

        {series.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {series.map((s) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                <span
                  className="inline-block w-3 h-0.5 rounded-full"
                  style={{
                    backgroundColor: s.dashed ? 'transparent' : s.color,
                    borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                    height: s.type === 'bar' ? '8px' : '2px',
                  }}
                />
                {s.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* SVG Plot Area */}
      <div className="relative select-none" style={{ height }}>
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full h-full cursor-crosshair touch-pan-y"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => setDragState(null)}
          onPointerLeave={() => {
            if (!dragState) setHoverX(null);
          }}
          onDoubleClick={() => {
            if (isZoomed) handleResetZoom();
          }}
          role="img"
          aria-label={`${title}: ${yLabel} versus ${xLabel}`}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={padLeft} y={padTop} width={plotW} height={plotH} />
            </clipPath>
          </defs>

          {/* Horizontal Grid Lines & Y Ticks */}
          {yTicks.map((t) => {
            const py = toPxY(t);
            return (
              <g key={`y-${t}`}>
                <line
                  x1={padLeft}
                  y1={py}
                  x2={width - padRight}
                  y2={py}
                  className="stroke-slate-100 dark:stroke-slate-800"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={py + 3.5}
                  textAnchor="end"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  {formatTick(t)}
                </text>
              </g>
            );
          })}

          {/* Vertical Grid Lines & X Ticks */}
          {xTicks.map((t) => {
            const px = toPxX(t);
            return (
              <g key={`x-${t}`}>
                <line
                  x1={px}
                  y1={padTop}
                  x2={px}
                  y2={padTop + plotH}
                  className="stroke-slate-100 dark:stroke-slate-800"
                  strokeWidth={1}
                />
                <text
                  x={px}
                  y={padTop + plotH + 15}
                  textAnchor="middle"
                  className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
                >
                  {formatTick(t)}
                </text>
              </g>
            );
          })}

          {/* Zero line */}
          {showZeroLine && bounds.yMin < 0 && bounds.yMax > 0 && (
            <line
              x1={padLeft}
              y1={baselineY}
              x2={width - padRight}
              y2={baselineY}
              className="stroke-slate-300 dark:stroke-slate-600"
              strokeWidth={1}
            />
          )}

          {/* Plot Border Axes */}
          <rect
            x={padLeft}
            y={padTop}
            width={plotW}
            height={plotH}
            fill="none"
            className="stroke-slate-200 dark:stroke-slate-700"
            strokeWidth={1}
          />

          {/* Data Series */}
          <g clipPath={`url(#${clipId})`}>
            {series.map((s) => {
              const type = s.type ?? 'line';
              const n = Math.min(s.x.length, s.y.length);
              if (n === 0) return null;

              if (type === 'bar') {
                const bw =
                  s.barWidth !== undefined
                    ? (s.barWidth / Math.max(1e-9, bounds.xMax - bounds.xMin)) * plotW
                    : Math.max(2, plotW / Math.max(1, n) - 2);
                return (
                  <g key={s.id} opacity={s.opacity ?? 0.72}>
                    {s.x.map((xv, i) => {
                      const yv = s.y[i];
                      if (yv === null || !Number.isFinite(yv)) return null;
                      const px = toPxX(xv) - bw / 2;
                      const py = toPxY(yv);
                      const bh = Math.abs(baselineY - py);
                      return (
                        <rect
                          key={i}
                          x={px}
                          y={Math.min(py, baselineY)}
                          width={Math.max(1.5, bw)}
                          height={Math.max(0.5, bh)}
                          fill={s.color}
                          rx={1}
                        />
                      );
                    })}
                  </g>
                );
              }

              if (type === 'stem') {
                const idxs = decimateIndices(n, 160);
                return (
                  <g key={s.id} opacity={s.opacity ?? 0.95}>
                    {idxs.map((i) => {
                      const yv = s.y[i];
                      if (yv === null || !Number.isFinite(yv)) return null;
                      const px = toPxX(s.x[i]);
                      const py = toPxY(yv);
                      return (
                        <g key={i}>
                          <line
                            x1={px}
                            y1={baselineY}
                            x2={px}
                            y2={py}
                            stroke={s.color}
                            strokeWidth={s.strokeWidth ?? 1.5}
                          />
                          <circle cx={px} cy={py} r={idxs.length > 90 ? 1.8 : 2.8} fill={s.color} />
                        </g>
                      );
                    })}
                  </g>
                );
              }

              // Line or Area: slice to visible window when zoomed for crisp high-res inspection
              const monotonic = isZoomed && isMonotonicIncreasing(s.x);
              const [visStart, visEnd] = monotonic
                ? visibleWindowIndices(s.x, bounds.xMin, bounds.xMax)
                : [0, n];
              const visLen = Math.max(0, visEnd - visStart);

              const maxDrawPts = Math.max(300, Math.floor(plotW * 1.4));
              let dPath = '';
              let started = false;
              let firstValidX = 0;
              let lastValidX = 0;

              if (visLen > maxDrawPts) {
                const bucketSize = visLen / (maxDrawPts / 2);
                for (let b = 0; b < Math.floor(maxDrawPts / 2); b++) {
                  const start = visStart + Math.floor(b * bucketSize);
                  const end = Math.min(visEnd, visStart + Math.floor((b + 1) * bucketSize));
                  let minIdx = -1;
                  let maxIdx = -1;
                  let minVal = Infinity;
                  let maxVal = -Infinity;
                  for (let i = start; i < end; i++) {
                    const yv = s.y[i];
                    if (yv === null || !Number.isFinite(yv)) continue;
                    if (yv < minVal) {
                      minVal = yv;
                      minIdx = i;
                    }
                    if (yv > maxVal) {
                      maxVal = yv;
                      maxIdx = i;
                    }
                  }
                  const ordered =
                    minIdx !== -1 && maxIdx !== -1
                      ? minIdx <= maxIdx
                        ? [minIdx, maxIdx]
                        : [maxIdx, minIdx]
                      : minIdx !== -1
                        ? [minIdx]
                        : maxIdx !== -1
                          ? [maxIdx]
                          : [];
                  for (const idx of ordered) {
                    const px = toPxX(s.x[idx]);
                    const py = toPxY(s.y[idx] as number);
                    if (!started) {
                      dPath += `M ${px.toFixed(1)} ${py.toFixed(1)}`;
                      firstValidX = px;
                      started = true;
                    } else {
                      dPath += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
                    }
                    lastValidX = px;
                  }
                }
              } else {
                for (let i = visStart; i < visEnd; i++) {
                  const yv = s.y[i];
                  if (yv === null || !Number.isFinite(yv)) {
                    started = false;
                    continue;
                  }
                  const px = toPxX(s.x[i]);
                  const py = toPxY(yv);
                  if (!started) {
                    dPath += `M ${px.toFixed(1)} ${py.toFixed(1)}`;
                    if (!firstValidX) firstValidX = px;
                    started = true;
                  } else {
                    dPath += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
                  }
                  lastValidX = px;
                }
              }

              return (
                <g key={s.id} opacity={s.opacity ?? 1}>
                  {type === 'area' && dPath && (
                    <path
                      d={`${dPath} L ${lastValidX.toFixed(1)} ${baselineY.toFixed(1)} L ${firstValidX.toFixed(1)} ${baselineY.toFixed(1)} Z`}
                      fill={s.color}
                      fillOpacity={0.14}
                    />
                  )}
                  <path
                    d={dPath}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={s.strokeWidth ?? 1.75}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={s.dashed ? '5 4' : undefined}
                  />
                  {s.showPoints &&
                    visLen <= 100 &&
                    s.x.slice(visStart, visEnd).map((xv, offset) => {
                      const i = visStart + offset;
                      const yv = s.y[i];
                      if (yv === null || !Number.isFinite(yv)) return null;
                      return (
                        <circle
                          key={i}
                          cx={toPxX(xv)}
                          cy={toPxY(yv)}
                          r={2.5}
                          fill={s.color}
                        />
                      );
                    })}
                </g>
              );
            })}

            {/* Vertical Annotation Markers */}
            {markers.map((m, idx) => {
              const px = toPxX(m.x);
              if (px < padLeft || px > width - padRight) return null;
              return (
                <g key={`m-${idx}`}>
                  <line
                    x1={px}
                    y1={padTop}
                    x2={px}
                    y2={padTop + plotH}
                    stroke={m.color}
                    strokeWidth={1.5}
                    strokeDasharray={m.dashed ? '4 3' : undefined}
                  />
                  <text
                    x={px + (px > width - padRight - 72 ? -5 : 5)}
                    y={padTop + 12 + (idx % 2) * 13}
                    textAnchor={px > width - padRight - 72 ? 'end' : 'start'}
                    fill={m.color}
                    className="font-mono text-[10px] font-semibold"
                  >
                    {m.label}
                  </text>
                </g>
              );
            })}

            {/* Animated Playback Cursor */}
            {cursorVisible && cursorPx !== null && (
              <g data-testid={testId ? `${testId}-cursor` : undefined}>
                <line
                  x1={cursorPx}
                  y1={padTop}
                  x2={cursorPx}
                  y2={padTop + plotH}
                  stroke={cursor?.color ?? '#0284C7'}
                  strokeWidth={1.75}
                  strokeOpacity={0.9}
                />
                {cursor?.label && (() => {
                  const badgeW = Math.min(82, cursor.label.length * 6.5 + 10);
                  const badgeX =
                    cursorPx > width - padRight - 84 ? cursorPx - badgeW : cursorPx + 4;
                  const badgeY = markers.length > 0 ? padTop + plotH - 22 : padTop + 4;
                  return (
                    <g>
                      <rect
                        x={badgeX}
                        y={badgeY}
                        width={badgeW}
                        height={16}
                        rx={3}
                        fill={cursor.color ?? '#0284C7'}
                        fillOpacity={0.92}
                      />
                      <text
                        x={badgeX + badgeW / 2}
                        y={badgeY + 11}
                        textAnchor="middle"
                        fill="#FFFFFF"
                        className="font-mono text-[9.5px] font-semibold"
                      >
                        {cursor.label}
                      </text>
                    </g>
                  );
                })()}
              </g>
            )}

            {/* Drag-to-zoom Selection Box */}
            {allowZoom && dragState && Math.abs(dragState.endPx - dragState.startPx) >= 4 && (
              <rect
                x={Math.min(dragState.startPx, dragState.endPx)}
                y={padTop}
                width={Math.abs(dragState.endPx - dragState.startPx)}
                height={plotH}
                fill="#0284C7"
                fillOpacity={0.14}
                stroke="#0284C7"
                strokeWidth={1}
                strokeDasharray="3 2"
              />
            )}

            {/* Interactive Crosshair */}
            {hoverReadout && (
              <line
                x1={hoverReadout.pxX}
                y1={padTop}
                x2={hoverReadout.pxX}
                y2={padTop + plotH}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            )}
          </g>

          {/* Axis Labels */}
          <text
            x={padLeft + plotW / 2}
            y={height - 6}
            textAnchor="middle"
            className="fill-slate-600 dark:fill-slate-400 text-[11px] font-medium"
          >
            {xLabel}
            {isZoomed ? ' (zoomed)' : ''}
          </text>
          <text
            x={14}
            y={padTop + plotH / 2}
            textAnchor="middle"
            transform={`rotate(-90 14 ${padTop + plotH / 2})`}
            className="fill-slate-600 dark:fill-slate-400 text-[11px] font-medium"
          >
            {yLabel}
          </text>
        </svg>

        {/* Floating Tooltip */}
        {hoverReadout && (
          <div
            className="pointer-events-none absolute top-2 z-10 max-w-[calc(100%-16px)] rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-2.5 py-1.5 shadow-sm text-[11px] font-mono tabular-nums"
            style={
              hoverReadout.pxX > width * 0.6
                ? { right: Math.max(8, width - hoverReadout.pxX + 12) }
                : { left: Math.max(8, hoverReadout.pxX + 12) }
            }
          >
            <div className="text-slate-500 dark:text-slate-400 mb-0.5 whitespace-nowrap">
              x = {hoverReadout.x.toFixed(Math.min(precision, 2))}
              {xUnit ? ` ${xUnit}` : ''}
            </div>
            {hoverReadout.items.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 truncate max-w-[180px]">
                  <span
                    className="inline-block w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                  {item.value === null ? '—' : item.value.toFixed(precision)}
                  {yUnit && item.value !== null ? ` ${yUnit}` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
