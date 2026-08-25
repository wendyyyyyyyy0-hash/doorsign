"""Fit the first-order thermal recovery model on a DECLARED recovery interval.

Model (docs/PHYSICS_AND_EXPERIMENT.md):

    T_in(t) = T_eq + A * exp(-k * (t - t0))

The fit is performed ONLY on the declared recovery interval, never across
door-open periods. The interval is declared either explicitly
(--recovery-start SECONDS [--recovery-end SECONDS]) or automatically from the
last OPEN->CLOSED transition in a `door_state` column. Without either, the
script refuses to fit.

Input formats:
  - simple CSV:  time_s, T_in_C [, door_state]
  - DoorSign samples export CSV (role/timestamp/temperature_c/door_state):
    pass --format doorsign; indoor rows are selected automatically.

Outputs: console report, JSON result file (--json), fit plot and residual
plot (PNG). Units: temperature in degC, time in seconds, k in 1/s,
tau = 1/k in seconds.

Claim boundary: a good fit describes relaxation toward equilibrium for this
setup. It does not establish causality and does not imply energy savings.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.optimize import curve_fit

CLAIM_NOTE = (
    "Fit describes empirical relaxation for this instrumented setup only. "
    "No causality claim; no energy-saving claim."
)


def model(t: np.ndarray, t_eq: float, amplitude: float, k: float) -> np.ndarray:
    return t_eq + amplitude * np.exp(-k * t)


def load_dataframe(csv: Path, fmt: str, time_col: str, temp_col: str) -> pd.DataFrame:
    df = pd.read_csv(csv)
    if fmt == "doorsign":
        need = {"role", "timestamp", "temperature_c"}
        missing = need - set(df.columns)
        if missing:
            raise SystemExit(f"doorsign format requires columns {sorted(need)}; missing {sorted(missing)}")
        df = df[df["role"] == "INDOOR"].copy()
        ts = pd.to_datetime(df["timestamp"], utc=True, format="mixed")
        df = df.assign(time_s=(ts - ts.iloc[0]).dt.total_seconds())
        df = df.rename(columns={"temperature_c": "T_in_C"})
    else:
        if time_col not in df.columns or temp_col not in df.columns:
            raise SystemExit(f"simple format requires columns '{time_col}' and '{temp_col}'")
    if "door_state" in df.columns:
        df["door_state"] = df["door_state"].fillna("CLOSED").astype(str).str.upper().str.strip()
    df = df.dropna(subset=["time_s", "T_in_C"]).sort_values("time_s").reset_index(drop=True)
    if len(df) < 8:
        raise SystemExit(f"only {len(df)} usable samples; need at least 8 to fit")
    return df


def declared_interval(df: pd.DataFrame, start: float | None, end: float | None) -> tuple[float, float]:
    t = df["time_s"].to_numpy(dtype=float)
    if start is None:
        if "door_state" not in df.columns:
            raise SystemExit(
                "recovery interval not declared: provide --recovery-start or a door_state column"
            )
        states = df["door_state"].to_numpy()
        closed_idx = np.where(states == "CLOSED")[0]
        open_idx = np.where(states == "OPEN")[0]
        if len(open_idx) == 0 or len(closed_idx) == 0:
            raise SystemExit("door_state present but no OPEN->CLOSED transition found")
        last_open = open_idx[-1]
        after = closed_idx[closed_idx > last_open]
        if len(after) == 0:
            raise SystemExit("door still open at end of data; recovery interval undefined")
        start = float(t[after[0]])
        print(f"auto-declared recovery start from OPEN->CLOSED transition: t={start:.1f} s")
    if end is None:
        end = float(t[-1])
    if end <= start:
        raise SystemExit(f"empty recovery interval [{start}, {end}]")
    return float(start), float(end)


def fit_recovery(csv: Path, fmt: str, time_col: str, temp_col: str,
                 start: float | None, end: float | None,
                 out_plot: Path, json_out: Path | None) -> dict:
    df = load_dataframe(csv, fmt, time_col, temp_col)
    t_all = df["time_s"].to_numpy(dtype=float)
    y_all = df["T_in_C"].to_numpy(dtype=float)

    t0, t1 = declared_interval(df, start, end)
    mask = (t_all >= t0) & (t_all <= t1)
    t = t_all[mask] - t0
    y = y_all[mask]
    if len(t) < 8:
        raise SystemExit(f"only {len(t)} samples inside the declared recovery interval; need at least 8")

    # Physical bounds: nonnegative rate; equilibrium and amplitude unconstrained.
    lower = [-np.inf, -np.inf, 0.0]
    upper = [np.inf, np.inf, np.inf]
    guess = [float(np.mean(y[-5:])), float(y[0] - np.mean(y[-5:])), 0.02]
    popt, pcov = curve_fit(model, t, y, p0=guess, bounds=(lower, upper), maxfev=40000)
    sigma = np.sqrt(np.diag(pcov))

    fitted = model(t, *popt)
    residual = y - fitted
    ss_res = float(np.sum(residual**2))
    ss_tot = float(np.sum((y - y.mean()) ** 2))
    r2 = 1 - ss_res / ss_tot if ss_tot > 0 else float("nan")
    rmse = float(np.sqrt(ss_res / len(t)))

    def param(value: float, err: float) -> dict:
        return {
            "value": round(float(value), 6),
            "stderr": round(float(err), 6),
            "ci95": [round(float(value - 1.96 * err), 6), round(float(value + 1.96 * err), 6)],
        }

    tau_s = round(float(1 / popt[2]), 3) if popt[2] > 0 else None
    tau_stderr = round(float(sigma[2] / popt[2] ** 2), 3) if popt[2] > 0 else None

    out_plot.parent.mkdir(parents=True, exist_ok=True)
    plt.figure(figsize=(8, 5))
    plt.plot(t, y, "o", markersize=3, label="measured")
    ts_fine = np.linspace(t[0], t[-1], 400)
    plt.plot(ts_fine, model(ts_fine, *popt), "-", label="fit")
    plt.xlabel("Time since recovery start (s)")
    plt.ylabel("Indoor temperature (°C)")
    plt.title(f"Recovery fit: k={popt[2]:.5f} s⁻¹, tau={tau_s if tau_s else '∞'} s, R²={r2:.3f}")
    plt.legend()
    plt.tight_layout()
    plt.savefig(out_plot, dpi=180)
    plt.close()

    residual_path = out_plot.with_name(out_plot.stem + "_residuals.png")
    plt.figure(figsize=(8, 4))
    plt.axhline(0, linewidth=1)
    plt.plot(t, residual, "o", markersize=3)
    plt.xlabel("Time since recovery start (s)")
    plt.ylabel("Residual (°C)")
    plt.title(f"Residuals (RMSE={rmse:.4f} °C)")
    plt.tight_layout()
    plt.savefig(residual_path, dpi=180)
    plt.close()

    result = {
        "model": "T_in(t) = T_eq + A*exp(-k*t)",
        "units": {"temperature": "degC", "time": "s", "k": "1/s", "tau": "s"},
        "input": str(csv),
        "recovery_interval": {"start_s": round(t0, 3), "end_s": round(t1, 3)},
        "n_samples": int(len(t)),
        "parameters": {
            "t_eq_c": param(popt[0], sigma[0]),
            "amplitude_c": param(popt[1], sigma[1]),
            "k_per_s": param(popt[2], sigma[2]),
            "tau_s": {"value": tau_s, "stderr": tau_stderr},
        },
        "fit_quality": {"rmse_c": round(rmse, 6), "r_squared": round(r2, 6)},
        "outputs": {"fit_plot": str(out_plot), "residual_plot": str(residual_path)},
        "claim_note": CLAIM_NOTE,
    }
    if json_out:
        json_out.parent.mkdir(parents=True, exist_ok=True)
        json_out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")

    print(f"recovery interval: [{t0:.1f}, {t1:.1f}] s  ({len(t)} samples)")
    print(f"T_eq = {popt[0]:.5f} ± {sigma[0]:.5f} °C")
    print(f"A    = {popt[1]:.5f} ± {sigma[1]:.5f} °C")
    print(f"k    = {popt[2]:.7f} ± {sigma[2]:.7f} s^-1")
    print(f"tau  = {tau_s} ± {tau_stderr if tau_stderr else '?'} s")
    print(f"R² = {r2:.4f}, RMSE = {rmse:.4f} °C")
    print(f"Saved {out_plot}")
    print(f"Saved {residual_path}")
    if json_out:
        print(f"Saved {json_out}")
    return result


def main():
    parser = argparse.ArgumentParser(description="Fit first-order thermal recovery model on a declared recovery interval")
    parser.add_argument("csv", type=Path)
    parser.add_argument("--format", choices=["simple", "doorsign"], default="simple")
    parser.add_argument("--time", default="time_s")
    parser.add_argument("--temperature", default="T_in_C")
    parser.add_argument("--recovery-start", type=float, default=None, help="seconds (relative to first sample)")
    parser.add_argument("--recovery-end", type=float, default=None, help="seconds (relative to first sample)")
    parser.add_argument("--output", type=Path, default=Path("analysis/output/recovery_fit.png"))
    parser.add_argument("--json", type=Path, default=None)
    args = parser.parse_args()

    fit_recovery(args.csv, args.format, args.time, args.temperature,
                 args.recovery_start, args.recovery_end, args.output, args.json)


if __name__ == "__main__":
    main()
