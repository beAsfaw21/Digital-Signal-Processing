/**
 * Consistent semantic signal color palette shared across all DSP laboratory plots.
 */

export const SIGNAL_COLORS = {
  original: '#2563EB', // Cobalt blue — transmitted / original x[n], s[n]
  noise: '#DC2626', // Coral red — noise w[n] / delayed copy x[n-k]
  received: '#D97706', // Amber — noisy received signal r[n], y[n]
  filtered: '#059669', // Emerald — filtered / recovered output
  correlation: '#0284C7', // Cerulean cyan — Rxx[k], Rxy[k]
  psdBefore: '#94A3B8', // Slate — PSD before filtering / reference
  psdAfter: '#0284C7', // Cerulean — PSD after filtering
  theory: '#475569', // Slate dashed — theoretical model
  histogram: '#0284C7', // Histogram bar fill
  pdfCurve: '#DC2626', // Theoretical PDF overlay
} as const;

export const SIGNAL_COLOR_LEGEND = [
  { key: 'original', label: 'Original / s[n]', color: SIGNAL_COLORS.original },
  { key: 'noise', label: 'Noise / Delayed', color: SIGNAL_COLORS.noise },
  { key: 'received', label: 'Received / r[n]', color: SIGNAL_COLORS.received },
  { key: 'filtered', label: 'Filtered Output', color: SIGNAL_COLORS.filtered },
  { key: 'correlation', label: 'Correlation', color: SIGNAL_COLORS.correlation },
] as const;
