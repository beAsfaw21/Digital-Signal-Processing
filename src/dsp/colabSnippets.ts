/**
 * Dynamic Google Colab Python (NumPy, SciPy, Matplotlib) code generators
 * synchronized with the current interactive simulator parameters.
 */

export function buildColabInv1(p: {
  n: number;
  gaussMean: number;
  gaussVar: number;
  uLow: number;
  uHigh: number;
  seed1: number;
  seed2: number;
}): string {
  const std = Math.sqrt(Math.max(0, p.gaussVar)).toFixed(3);
  return `import numpy as np
import matplotlib.pyplot as plt

N = ${p.n}
rng1 = np.random.default_rng(${p.seed1})
rng2 = np.random.default_rng(${p.seed2})

x_gauss_1 = rng1.normal(loc=${p.gaussMean.toFixed(2)}, scale=${std}, size=N)
x_gauss_2 = rng2.normal(loc=${p.gaussMean.toFixed(2)}, scale=${std}, size=N)
x_unif = rng1.uniform(low=${p.uLow.toFixed(2)}, high=${p.uHigh.toFixed(2)}, size=N)

fig, axes = plt.subplots(3, 1, figsize=(10, 7), sharex=True)
axes[0].plot(x_gauss_1); axes[0].set_title(f"Gaussian Realization 1 (seed=${p.seed1})")
axes[1].plot(x_gauss_2, color="tab:red"); axes[1].set_title(f"Gaussian Realization 2 (seed=${p.seed2})")
axes[2].plot(x_unif, color="tab:green"); axes[2].set_title("Uniform Random Signal")
for ax in axes: ax.grid(True, alpha=0.3); ax.set_ylabel("Amplitude")
axes[2].set_xlabel("Sample index n")
plt.tight_layout(); plt.show()`;
}

export function buildColabInv2(p: {
  n: number;
  gaussMean: number;
  gaussVar: number;
  uLow: number;
  uHigh: number;
  seed: number;
}): string {
  const std = Math.sqrt(Math.max(0, p.gaussVar)).toFixed(3);
  return `import numpy as np
from scipy.stats import norm, uniform
import matplotlib.pyplot as plt

N = ${p.n}
rng = np.random.default_rng(${p.seed})
x_g = rng.normal(${p.gaussMean.toFixed(2)}, ${std}, N)
x_u = rng.uniform(${p.uLow.toFixed(2)}, ${p.uHigh.toFixed(2)}, N)

print(f"Gaussian: sample mean={np.mean(x_g):.4f} (theo=${p.gaussMean.toFixed(2)}), "
      f"unbiased var={np.var(x_g, ddof=1):.4f} (theo=${p.gaussVar.toFixed(2)})")
theo_u_mean = 0.5 * (${p.uLow.toFixed(2)} + ${p.uHigh.toFixed(2)})
theo_u_var = (${p.uHigh.toFixed(2)} - ${p.uLow.toFixed(2)})**2 / 12
print(f"Uniform : sample mean={np.mean(x_u):.4f} (theo={theo_u_mean:.4f}), "
      f"unbiased var={np.var(x_u, ddof=1):.4f} (theo={theo_u_var:.4f})")

fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4))
ax1.hist(x_g, bins=30, density=True, alpha=0.65, label="Sample histogram")
xg = np.linspace(x_g.min(), x_g.max(), 200)
ax1.plot(xg, norm.pdf(xg, ${p.gaussMean.toFixed(2)}, ${std}), 'r-', lw=2, label="Gaussian PDF")
ax1.set_title(f"Gaussian Distribution (N={N})"); ax1.legend(); ax1.grid(True, alpha=0.3)

ax2.hist(x_u, bins=30, density=True, alpha=0.65, label="Sample histogram")
xu = np.linspace(${p.uLow.toFixed(2)} - 0.5, ${p.uHigh.toFixed(2)} + 0.5, 200)
ax2.plot(xu, uniform.pdf(xu, ${p.uLow.toFixed(2)}, ${(p.uHigh - p.uLow).toFixed(2)}), 'r-', lw=2, label="Uniform PDF")
ax2.set_title(f"Uniform Distribution (N={N})"); ax2.legend(); ax2.grid(True, alpha=0.3)
plt.tight_layout(); plt.show()`;
}

export function buildColabInv3(p: {
  n: number;
  a: number;
  variance: number;
  maxLag: number;
  seed: number;
}): string {
  return `import numpy as np
from scipy.signal import lfilter
import matplotlib.pyplot as plt

N, a, var_w, max_lag = ${p.n}, ${p.a.toFixed(2)}, ${p.variance.toFixed(2)}, ${p.maxLag}
rng = np.random.default_rng(${p.seed})
w = rng.normal(0, np.sqrt(var_w), N)
x = lfilter([1.0], [1.0, -a], w)  # x[n] = a * x[n-1] + w[n]

def autocorr_biased(sig, K):
    lags = np.arange(-K, K + 1)
    r = np.array([np.sum(sig[abs(k):] * sig[:len(sig)-abs(k)]) / len(sig) for k in lags])
    return lags, r

lags, r_white = autocorr_biased(w, max_lag)
_, r_ar1 = autocorr_biased(x, max_lag)
r_theo = (var_w / (1 - a**2)) * (a ** np.abs(lags))

plt.figure(figsize=(9, 4))
plt.stem(lags, r_ar1, label=f"AR(1) a={a}")
plt.plot(lags, r_theo, 'r--', label="Theoretical Rxx[k]")
plt.stem(lags, r_white, linefmt='C7:', markerfmt='C7x', label="White noise")
plt.xlabel("Lag k (samples)"); plt.ylabel("Rxx[k] (biased)")
plt.title("Autocorrelation Comparison"); plt.legend(); plt.grid(True, alpha=0.3)
plt.show()`;
}

export function buildColabInv4(p: {
  fs: number;
  n: number;
  a: number;
  variance: number;
  segLen: number;
  overlapPct: number;
  seed: number;
}): string {
  const noverlap = Math.floor(p.segLen * (p.overlapPct / 100));
  return `import numpy as np
from scipy.signal import lfilter, welch
import matplotlib.pyplot as plt

fs, N, a, var_w = ${p.fs}, ${p.n}, ${p.a.toFixed(2)}, ${p.variance.toFixed(2)}
rng = np.random.default_rng(${p.seed})
w = rng.normal(0, np.sqrt(var_w), N)
x = lfilter([1.0], [1.0, -a], w)

f, Pxx_w = welch(w, fs=fs, window='hann', nperseg=${p.segLen}, noverlap=${noverlap})
_, Pxx_x = welch(x, fs=fs, window='hann', nperseg=${p.segLen}, noverlap=${noverlap})

omega = 2 * np.pi * f / fs
S_theo = (2 * var_w / fs) / (1 + a**2 - 2 * a * np.cos(omega))

plt.figure(figsize=(9, 4))
plt.plot(f, Pxx_w, color='gray', alpha=0.7, label='White noise (Welch)')
plt.plot(f, Pxx_x, label=f'AR(1) a={a} (Welch)')
plt.plot(f, S_theo, 'r--', label='Theoretical Wiener-Khinchin')
plt.xlabel("Frequency (Hz)"); plt.ylabel("PSD (V^2/Hz)")
plt.title("Power Spectral Density (Welch Method)"); plt.legend(); plt.grid(True, alpha=0.3)
plt.show()`;
}

export function buildColabInv5(p: {
  fs: number;
  n: number;
  freqHz: number;
  amplitude: number;
  dist: 'gaussian' | 'uniform';
  noiseVar: number;
  filterType: string;
  cutoffHz: number;
  order: number;
  seed: number;
}): string {
  const noiseLine =
    p.dist === 'uniform'
      ? `half = np.sqrt(3 * ${p.noiseVar.toFixed(2)}); w = rng.uniform(-half, half, N)`
      : `w = rng.normal(0, np.sqrt(${p.noiseVar.toFixed(2)}), N)`;
  const filterBlock =
    p.filterType === 'butterworth'
      ? `b, a_f = butter(2, ${p.cutoffHz} / (fs / 2), btype='low')`
      : p.filterType === 'moving-average'
        ? `M = max(2, ${Math.round(p.order / 3)}); b, a_f = np.ones(M)/M, [1.0]`
        : `b, a_f = firwin(${p.order} + 1, ${p.cutoffHz}, fs=fs), [1.0]`;

  return `import numpy as np
from scipy.signal import butter, firwin, filtfilt, welch

fs, N = ${p.fs}, ${p.n}
t = np.arange(N) / fs
s = ${p.amplitude.toFixed(2)} * np.sin(2 * np.pi * ${p.freqHz} * t)
rng = np.random.default_rng(${p.seed})
${noiseLine}
r = s + w

${filterBlock}
y = filtfilt(b, a_f, r)

snr_in = 10 * np.log10(np.mean(s**2) / np.mean(w**2))
snr_out = 10 * np.log10(np.mean(s**2) / np.mean((y - s)**2))
print(f"Noise mean={np.mean(w):.4f}, unbiased var={np.var(w, ddof=1):.4f}")
print(f"SNR before={snr_in:.2f} dB, after={snr_out:.2f} dB, gain={snr_out-snr_in:+.2f} dB")`;
}
