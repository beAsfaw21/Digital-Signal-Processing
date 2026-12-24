/**
 * Google Colab Python code snippets for Group 9 — Chapter 9:
 * Discrete-Time Random Signals & Radar Target Detection.
 *
 * Strictly aligned with the starter notebook (`np.random.seed(9)`,
 * numpy / scipy.signal / matplotlib).
 */

export const COLAB_NOTEBOOK_URL = '/DSP_Group9_Random_Signals_Radar_Complete.ipynb';
export const COLAB_NOTEBOOK_FILENAME = 'DSP_Group9_Random_Signals_Radar_Complete.ipynb';

export const EXP1_COLAB_CODE = `import numpy as np
import matplotlib.pyplot as plt

np.random.seed(9)
N = 1000
mu_g, var_g = 2.0, 2.25
std_g = np.sqrt(var_g)
a_u, b_u = -2.0, 2.0

# Two independent realizations from the same distributions
g1 = np.random.normal(mu_g, std_g, N)
g2 = np.random.normal(mu_g, std_g, N)
u1 = np.random.uniform(a_u, b_u, N)
u2 = np.random.uniform(a_u, b_u, N)

# Independent zero-mean white Gaussian noise sequence
white_noise = np.random.normal(0.0, 1.0, N)

n_show = np.arange(200)
fig, axes = plt.subplots(2, 1, figsize=(10, 5.5), sharex=True)
axes[0].plot(n_show, g1[:200], color="#2563EB", label="Gaussian Realization 1")
axes[0].plot(n_show, g2[:200], color="#EA580C", alpha=0.85, label="Gaussian Realization 2")
axes[0].set_ylabel("Amplitude")
axes[0].set_title(f"Gaussian Random Signals (mean={mu_g}, var={var_g})")
axes[0].legend(); axes[0].grid(True, alpha=0.3)

axes[1].plot(n_show, u1[:200], color="#2563EB", label="Uniform Realization 1")
axes[1].plot(n_show, u2[:200], color="#EA580C", alpha=0.85, label="Uniform Realization 2")
axes[1].set_xlabel("Sample index n"); axes[1].set_ylabel("Amplitude")
axes[1].set_title(f"Uniform Random Signals [{a_u}, {b_u}]")
axes[1].legend(); axes[1].grid(True, alpha=0.3)
plt.tight_layout(); plt.show()`;

export const EXP2_COLAB_CODE = `import numpy as np
import matplotlib.pyplot as plt

np.random.seed(9)
mu_g, var_g = 2.0, 2.25
std_g = np.sqrt(var_g)
a_u, b_u = -2.0, 2.0
theo_mean_u = 0.5 * (a_u + b_u)
theo_var_u = ((b_u - a_u) ** 2) / 12.0

for N in [100, 1000, 10000]:
    g = np.random.normal(mu_g, std_g, N)
    u = np.random.uniform(a_u, b_u, N)
    print(
        f"N={N:5d} | Gauss mean={np.mean(g):.4f} (theo {mu_g:.2f}), "
        f"var={np.var(g, ddof=1):.4f} (theo {var_g:.2f}) | "
        f"Unif mean={np.mean(u):.4f} (theo {theo_mean_u:.2f}), "
        f"var={np.var(u, ddof=1):.4f} (theo {theo_var_u:.4f})"
    )

# Normalized histograms with theoretical PDFs for N = 10000
x_g = np.linspace(mu_g - 4*std_g, mu_g + 4*std_g, 400)
pdf_g = (1 / np.sqrt(2*np.pi*var_g)) * np.exp(-((x_g - mu_g)**2) / (2*var_g))

x_u = np.linspace(a_u - 1.0, b_u + 1.0, 400)
pdf_u = np.where((x_u >= a_u) & (x_u <= b_u), 1.0 / (b_u - a_u), 0.0)

fig, axes = plt.subplots(1, 2, figsize=(11, 4))
axes[0].hist(g, bins=30, density=True, color="#2563EB", alpha=0.6, label="Empirical histogram")
axes[0].plot(x_g, pdf_g, color="#DC2626", lw=2, label="Theoretical Gaussian PDF")
axes[0].set_title("Gaussian PDF vs Histogram (N=10,000)")
axes[0].set_xlabel("Value x"); axes[0].set_ylabel("Density")
axes[0].legend(); axes[0].grid(True, alpha=0.3)

axes[1].hist(u, bins=30, density=True, color="#EA580C", alpha=0.6, label="Empirical histogram")
axes[1].plot(x_u, pdf_u, color="#DC2626", lw=2, label="Theoretical Uniform PDF")
axes[1].set_title("Uniform PDF vs Histogram (N=10,000)")
axes[1].set_xlabel("Value x"); axes[1].set_ylabel("Density")
axes[1].legend(); axes[1].grid(True, alpha=0.3)
plt.tight_layout(); plt.show()`;

export const EXP3_COLAB_CODE = `import numpy as np
import matplotlib.pyplot as plt

def generate_ar1(n, a, noise_var=1.0, burn_in=500, seed=9):
    rng = np.random.default_rng(seed)
    w = rng.normal(0.0, np.sqrt(noise_var), n + burn_in)
    x = np.zeros(n + burn_in)
    for i in range(1, n + burn_in):
        x[i] = a * x[i - 1] + w[i]
    return x[burn_in:]  # Discard initial transient

def biased_autocorr(x, max_lag=50):
    x0 = x - np.mean(x)
    n = len(x0)
    full = np.correlate(x0, x0, mode="full") / n  # Biased estimator (1/N)
    center = n - 1
    lags = np.arange(0, max_lag + 1)
    r = full[center : center + max_lag + 1]
    rho = r / r[0] if r[0] != 0 else np.zeros_like(r)
    return lags, r, rho

N = 12000
max_lag = 40
a_values = [0.0, 0.5, 0.9]
colors = {0.0: "#2563EB", 0.5: "#0F766E", 0.9: "#7C3AED"}

plt.figure(figsize=(10, 4.5))
for a in a_values:
    x = generate_ar1(N, a, noise_var=1.0, burn_in=500, seed=9)
    lags, r, rho = biased_autocorr(x, max_lag)
    label = "White noise (a = 0.0)" if a == 0.0 else f"AR(1) (a = {a})"
    plt.plot(lags, rho, marker="o", ms=3, color=colors[a], label=label)
    print(f"a={a:.1f} | R_hat[0]={r[0]:.4f}, rho[0]={rho[0]:.4f}, rho[1]={rho[1]:.4f}, rho[5]={rho[5]:.4f}")

plt.axhline(0, color="gray", lw=0.8)
plt.xlabel("Lag k (samples)")
plt.ylabel("Normalized autocorrelation rho_X[k]")
plt.title("Biased/Normalized Autocorrelation: White Noise vs AR(1)")
plt.legend(); plt.grid(True, alpha=0.3); plt.tight_layout(); plt.show()`;

export const EXP4_COLAB_CODE = `import numpy as np
import matplotlib.pyplot as plt
from scipy import signal

fs = 1000.0
N = 12000
nperseg = 1024
noverlap = nperseg // 2
a_values = [0.0, 0.5, 0.9]
colors = {0.0: "#2563EB", 0.5: "#0F766E", 0.9: "#7C3AED"}

plt.figure(figsize=(10, 4.5))
for a in a_values:
    rng = np.random.default_rng(9)
    w = rng.normal(0.0, 1.0, N + 500)
    x = np.zeros(N + 500)
    for i in range(1, N + 500):
        x[i] = a * x[i - 1] + w[i]
    x = x[500:]
    f, Pxx = signal.welch(
        x, fs=fs, window="hann", nperseg=nperseg,
        noverlap=noverlap, detrend="constant", scaling="density"
    )
    label = "White noise (a = 0.0)" if a == 0.0 else f"AR(1) (a = {a})"
    plt.semilogy(f, Pxx, color=colors[a], label=label)

plt.xlabel("Frequency (Hz)")
plt.ylabel("PSD (V^2 / Hz)")
plt.title(f"Welch PSD Estimate (fs={fs:.0f} Hz, nperseg={nperseg}, overlap={noverlap}, Hann)")
plt.legend(); plt.grid(True, alpha=0.3); plt.tight_layout(); plt.show()`;

export const EXP5_COLAB_CODE = `import numpy as np
import matplotlib.pyplot as plt

c = 3e8          # Speed of light (m/s)
fs = 10e6        # Sampling frequency (10 MHz -> 15 m/sample)
N = 1000         # Observation window length
pulse_len = 40   # Simple Hann-windowed sinusoidal pulse
noise_var = 0.25 # Additive white Gaussian noise variance
rng = np.random.default_rng(9)

# 1. Transmitted pulse x[n]
u = np.linspace(0, 1, pulse_len)
env = 0.5 * (1 - np.cos(2 * np.pi * u))
tx = np.zeros(N)
tx[:pulse_len] = env * np.sin(2 * np.pi * 6 * u)

# 2. Target echo model: y[n] = A1*x[n-n1] + A2*x[n-n2] + w[n]
targets = [(3000.0, 0.85), (6750.0, 0.65)]
reflected = np.zeros(N)
for dist_m, amp in targets:
    n0 = int(round((2 * dist_m / c) * fs))
    reflected[n0:] += amp * tx[: N - n0]

noise = rng.normal(0.0, np.sqrt(noise_var), N)
rx = reflected + noise

# 3. Cross-correlation R_xy[k] (non-negative lags)
full_cc = np.correlate(rx, tx, mode="full") / N
lags = np.arange(0, N - pulse_len + 1)
r_xy = full_cc[N - 1 : N - 1 + len(lags)]

est_lag = int(np.argmax(r_xy))
est_tau = est_lag / fs
est_dist = c * est_tau / 2
snr_db = 10 * np.log10(np.mean(reflected**2) / np.mean(noise**2))

print(f"Peak lag = {est_lag} samples, tau = {est_tau*1e6:.2f} us")
print(f"Estimated range (Target 1) = {est_dist:.1f} m | SNR = {snr_db:.2f} dB")

fig, axes = plt.subplots(3, 1, figsize=(10, 7))
axes[0].plot(tx, color="#2563EB", label="Transmitted x[n]")
axes[0].set_ylabel("Amplitude"); axes[0].legend(); axes[0].grid(True, alpha=0.3)

axes[1].plot(rx, color="#EA580C", label="Received y[n] (echo + noise)")
axes[1].plot(noise, color="#DC2626", alpha=0.45, label="Noise w[n]")
axes[1].set_ylabel("Amplitude"); axes[1].legend(); axes[1].grid(True, alpha=0.3)

axes[2].plot(lags, r_xy, color="#7C3AED", label="Cross-correlation R_xy[k]")
axes[2].axvline(est_lag, color="#7C3AED", ls="--", label=f"Peak k={est_lag} ({est_dist:.0f} m)")
axes[2].set_xlabel("Lag k (samples)"); axes[2].set_ylabel("R_xy[k]")
axes[2].legend(); axes[2].grid(True, alpha=0.3)
plt.tight_layout(); plt.show()`;
