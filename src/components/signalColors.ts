/**
 * Consistent semantic signal color palette for Group 9 — Chapter 9:
 * Discrete-Time Random Signals & Radar Target Detection.
 */

export const SIGNAL_COLORS = {
  // Required course palette
  transmitted: '#2563EB', // Blue — transmitted pulse / primary reference x[n]
  received: '#EA580C', // Orange — received noisy echo y[n]
  noise: '#DC2626', // Red — additive noise w[n] / delayed copy x[n-k]
  correlation: '#7C3AED', // Purple — R_XX[k], rho_X[k], R_XY[k]

  // Supporting plot series (used for multi-parameter comparisons)
  original: '#2563EB',
  gaussian: '#2563EB',
  uniform: '#EA580C',
  arMid: '#0F766E', // Deep teal — AR(1) moderate a = 0.5
  arHigh: '#7C3AED', // Purple — AR(1) strong a = 0.9
  whiteRef: '#2563EB', // Blue — white noise reference a = 0.0
  theory: '#64748B', // Slate-500 dashed — theoretical curve (readable on light & dark)
  histogram: '#2563EB', // Normalized histogram fill
  pdfCurve: '#DC2626', // Theoretical PDF overlay
} as const;

export const SIGNAL_COLOR_LEGEND = [
  { key: 'transmitted', label: 'Transmitted x[n]', color: SIGNAL_COLORS.transmitted },
  { key: 'received', label: 'Received y[n]', color: SIGNAL_COLORS.received },
  { key: 'noise', label: 'Noise w[n]', color: SIGNAL_COLORS.noise },
  { key: 'correlation', label: 'Correlation R[k]', color: SIGNAL_COLORS.correlation },
] as const;
