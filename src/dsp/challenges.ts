/**
 * Learning Challenges data for Chapter 9: Discrete-Time Random Signals.
 */

export interface ChallengeOption {
  id: string;
  label: string;
}

export interface ChallengeItem {
  id: string;
  number: number;
  topic: string;
  question: string;
  codeSnippet?: string;
  options: ChallengeOption[];
  correctId: string;
  explanation: string;
  tryLabId: 'correlation' | 'psd' | 'noise-removal' | 'concepts';
  tryHint: string;
}

export const CHALLENGES: ChallengeItem[] = [
  {
    id: 'periodic-autocorr',
    number: 1,
    topic: 'Autocorrelation',
    question:
      'Can you identify a periodic sinusoidal signal buried in white noise using its autocorrelation Rxx[k]?',
    codeSnippet: 'x[n] = A * np.sin(2*np.pi*f0*n/fs) + w[n]',
    options: [
      {
        id: 'a',
        label: 'No, additive white noise completely destroys the autocorrelation shape at all lags.',
      },
      {
        id: 'b',
        label: 'Yes: white noise only adds a spike at lag k = 0, while the sinusoid produces repeating cosine peaks at nonzero lags.',
      },
      {
        id: 'c',
        label: 'Yes, because autocorrelation shifts the frequency of the noise to DC.',
      },
      {
        id: 'd',
        label: 'No, autocorrelation is always strictly decreasing for every discrete-time signal.',
      },
    ],
    correctId: 'b',
    explanation:
      'Because white noise is uncorrelated with itself at nonzero lags, its contribution σ_w²·δ[k] appears only at k = 0. For k ≠ 0, Rxx[k] simplifies to (A²/2)·cos(ω₀k), cleanly revealing the hidden period even when the time waveform looks noisy.',
    tryLabId: 'correlation',
    tryHint: 'Open Correlation Lab, choose Periodic Sinusoid + Noise, and raise noise variance.',
  },
  {
    id: 'noise-variance-effect',
    number: 2,
    topic: 'Autocorrelation',
    question:
      'In a periodic signal plus white noise, what happens to the unnormalized autocorrelation Rxx[k] when the noise variance σ_w² increases?',
    codeSnippet: 'Rxx[k] = (A**2 / 2) * np.cos(w0 * k) + sigma_w**2 * (k == 0)',
    options: [
      {
        id: 'a',
        label: 'The entire autocorrelation curve shifts upward equally across all lags.',
      },
      {
        id: 'b',
        label: 'The spike at lag k = 0 grows taller (higher total power), while nonzero lag cosine peaks remain near A²/2 with slightly larger finite-sample fluctuation.',
      },
      {
        id: 'c',
        label: 'The spacing between periodic peaks gets wider.',
      },
      {
        id: 'd',
        label: 'The value at lag k = 0 drops toward zero.',
      },
    ],
    correctId: 'b',
    explanation:
      'Rxx[0] equals the total average signal power E{x²[n]} = A²/2 + σ_w². Increasing noise variance directly raises the center spike at lag 0. On normalized autocorrelation (Rxx[k]/Rxx[0]), this causes the nonzero lag peaks to shrink proportionally relative to 1.0.',
    tryLabId: 'correlation',
    tryHint: 'Switch between Biased and Normalized autocorrelation while sliding Noise Variance.',
  },
  {
    id: 'delay-xcorr',
    number: 3,
    topic: 'Cross-Correlation',
    question:
      'A radar transmits pulse x[n] and receives y[n] = x[n − 32] + w[n]. How do you estimate the unknown delay d?',
    codeSnippet: 'Rxy = np.correlate(y, x, mode="full"); d_hat = lags[np.argmax(Rxy)]',
    options: [
      {
        id: 'a',
        label: 'Find the lag where cross-correlation Rxy[k] reaches zero.',
      },
      {
        id: 'b',
        label: 'Take the average amplitude of y[n] and divide by the variance of x[n].',
      },
      {
        id: 'c',
        label: 'Find the lag k that maximizes cross-correlation Rxy[k] between received and transmitted signals.',
      },
      {
        id: 'd',
        label: 'Compute the autocorrelation of y[n] alone and read lag 0.',
      },
    ],
    correctId: 'c',
    explanation:
      'When y[n] aligns with a shifted copy of x[n] at k = d, all matching signal samples multiply positively and add coherently, while uncorrelated noise averages toward zero. This matched-filter peak occurs at k = 32.',
    tryLabId: 'correlation',
    tryHint: 'Switch to Cross-Correlation (Signal Delay Detection Laboratory) and sweep the delay.',
  },
  {
    id: 'white-noise-flat-psd',
    number: 4,
    topic: 'Power Spectral Density',
    question:
      'According to the Wiener–Khinchin theorem, why does ideal discrete-time white noise have a flat theoretical PSD?',
    codeSnippet: 'Sx(e^jw) = sum_k Rxx[k] * exp(-j*w*k) = sigma_w**2',
    options: [
      {
        id: 'a',
        label: 'Because its autocorrelation is a single impulse Rxx[k] = σ_w²·δ[k], whose DTFT is constant across all frequencies.',
      },
      {
        id: 'b',
        label: 'Because white noise contains only a single pure sine wave at half the sampling frequency.',
      },
      {
        id: 'c',
        label: 'Because Welch’s method forces every spectrum to be flat.',
      },
      {
        id: 'd',
        label: 'Because its mean is always nonzero.',
      },
    ],
    correctId: 'a',
    explanation:
      'The DTFT of a discrete impulse δ[k] is identically 1 for every frequency ω ∈ [−π, π]. Therefore Sx(e^jω) = σ_w², meaning signal power is distributed equally across all frequencies (and one-sided PSD in Hz is 2σ_w² / fs).',
    tryLabId: 'psd',
    tryHint: 'Inspect White Noise in PSD Analysis and compare Welch estimate against the dashed theory line.',
  },
  {
    id: 'lpf-psd-effect',
    number: 5,
    topic: 'Power Spectral Density',
    question:
      'When white noise passes through a digital low-pass filter, what happens to its PSD and autocorrelation?',
    codeSnippet: 'Sy(e^jw) = |H(e^jw)|**2 * Sx(e^jw)',
    options: [
      {
        id: 'a',
        label: 'All noise power disappears completely at every frequency.',
      },
      {
        id: 'b',
        label: 'High-frequency power is attenuated while low-frequency power remains, and the autocorrelation broadens to nonzero lags (the noise becomes correlated).',
      },
      {
        id: 'c',
        label: 'The PSD stays flat, only shifting upward in dB.',
      },
      {
        id: 'd',
        label: 'Only the histogram shape changes while PSD and autocorrelation remain identical.',
      },
    ],
    correctId: 'b',
    explanation:
      'Linear filtering shapes the noise spectrum by |H(e^jω)|². Removing high-frequency components reduces total power and forces adjacent output samples to become correlated, widening Ryy[k] beyond lag 0. Passband noise still remains.',
    tryLabId: 'psd',
    tryHint: 'Select Low-Pass Filtered White Noise in PSD Analysis and lower the cutoff frequency.',
  },
  {
    id: 'same-mean-var-diff-rxx',
    number: 6,
    topic: 'Statistical Properties',
    question:
      'Can two random signals have the exact same mean and variance yet completely different autocorrelation Rxx[k] and PSD?',
    codeSnippet: 'mean(x1) == mean(x2), var(x1) == var(x2), Rxx1 != Rxx2',
    options: [
      {
        id: 'a',
        label: 'No, mean and variance uniquely determine both autocorrelation and frequency content.',
      },
      {
        id: 'b',
        label: 'Yes: mean and variance only describe single-sample amplitude statistics (lag 0), whereas autocorrelation describes how samples relate across time lags.',
      },
      {
        id: 'c',
        label: 'Only if one of the signals is complex-valued.',
      },
      {
        id: 'd',
        label: 'Only when fewer than 100 samples are collected.',
      },
    ],
    correctId: 'b',
    explanation:
      'White noise and heavily low-pass correlated noise can share μ = 0 and σ² = 1. However, white noise jumps unpredictably sample-to-sample (Rxx[1] ≈ 0, flat PSD), while correlated noise varies smoothly (Rxx[1] > 0, low-pass PSD).',
    tryLabId: 'concepts',
    tryHint: 'Compare Gaussian White Noise and Gaussian Correlated Noise in Supporting Concepts.',
  },
  {
    id: 'gaussian-vs-white',
    number: 7,
    topic: 'Noise Classification',
    question:
      'Which statement accurately distinguishes "Gaussian" noise from "White" noise?',
    codeSnippet: 'Gaussian -> PDF shape | White -> Rxx[k] = var * delta[k]',
    options: [
      {
        id: 'a',
        label: 'They mean the same thing: any white noise must have a bell-curve histogram.',
      },
      {
        id: 'b',
        label: 'Gaussian describes the frequency spectrum, while white describes the amplitude histogram.',
      },
      {
        id: 'c',
        label: 'Gaussian describes the amplitude probability distribution (PDF), while white describes sample-to-sample uncorrelation and a flat PSD across frequency.',
      },
      {
        id: 'd',
        label: 'Uniform noise cannot be white because it has sharp histogram edges.',
      },
    ],
    correctId: 'c',
    explanation:
      'Amplitude distribution and spectral correlation are independent properties. Uniform white noise is flat-spectrum yet non-Gaussian; AR(1) Gaussian noise has a bell-curve histogram yet is colored (correlated), not white.',
    tryLabId: 'concepts',
    tryHint: 'Test all 4 scenarios in the Gaussian vs White Noise matrix inside Supporting Concepts.',
  },
];
