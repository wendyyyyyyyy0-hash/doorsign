from __future__ import annotations

import argparse
from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from scipy.optimize import curve_fit


def model(t, t_eq, amplitude, k):
    return t_eq + amplitude * np.exp(-k * t)


def main():
    parser = argparse.ArgumentParser(description="Fit first-order thermal recovery model")
    parser.add_argument("csv", type=Path)
    parser.add_argument("--time", default="time_s")
    parser.add_argument("--temperature", default="T_in_C")
    parser.add_argument("--output", type=Path, default=Path("analysis/output/recovery_fit.png"))
    args = parser.parse_args()

    df = pd.read_csv(args.csv).dropna(subset=[args.time, args.temperature]).copy()
    t = df[args.time].to_numpy(dtype=float)
    y = df[args.temperature].to_numpy(dtype=float)
    t = t - t[0]

    guess = [float(y[-1]), float(y[0] - y[-1]), 0.05]
    popt, pcov = curve_fit(model, t, y, p0=guess, maxfev=20000)
    sigma = np.sqrt(np.diag(pcov))
    fitted = model(t, *popt)
    residual = y - fitted

    args.output.parent.mkdir(parents=True, exist_ok=True)
    plt.figure(figsize=(8, 5))
    plt.plot(t, y, "o", label="measured")
    plt.plot(t, fitted, "-", label="fit")
    plt.xlabel("Time since recovery start (s)")
    plt.ylabel("Indoor temperature (°C)")
    plt.legend()
    plt.tight_layout()
    plt.savefig(args.output, dpi=180)
    plt.close()

    residual_path = args.output.with_name(args.output.stem + "_residuals.png")
    plt.figure(figsize=(8, 4))
    plt.axhline(0, linewidth=1)
    plt.plot(t, residual, "o")
    plt.xlabel("Time since recovery start (s)")
    plt.ylabel("Residual (°C)")
    plt.tight_layout()
    plt.savefig(residual_path, dpi=180)
    plt.close()

    print(f"T_eq = {popt[0]:.5f} ± {sigma[0]:.5f} °C")
    print(f"Amplitude = {popt[1]:.5f} ± {sigma[1]:.5f} °C")
    print(f"k = {popt[2]:.7f} ± {sigma[2]:.7f} s^-1")
    print(f"tau = {1/popt[2]:.3f} s" if popt[2] > 0 else "tau undefined")
    print(f"Saved {args.output}")
    print(f"Saved {residual_path}")


if __name__ == "__main__":
    main()
