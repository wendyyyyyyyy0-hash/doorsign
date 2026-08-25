# Analysis

The analysis layer is intentionally separate from the production web app. It supports reproducible physics work from exported experimental CSV data, and never requires the dashboard or database to run.

## Environment (fresh setup)

```bash
python3.12 -m venv .venv        # Python 3.11+ required (scipy >= 1.14)
source .venv/bin/activate
pip install -r analysis/requirements.txt
```

## Fitting the recovery model

```bash
python analysis/fit_recovery.py data/example_recovery.csv \
  --json analysis/output/example_fit.json
```

The model is `T_in(t) = T_eq + A·exp(-k·(t − t0))`, fitted **only on a declared
recovery interval**:

- automatic: the last `OPEN -> CLOSED` transition in a `door_state` column;
- explicit: `--recovery-start SECONDS [--recovery-end SECONDS]`;
- without either, the script refuses to fit.

Input formats:

- simple CSV: `time_s,T_in_C[,door_state]` (see `data/example_recovery.csv`,
  synthetic ground truth: k = 0.02 s⁻¹, tau = 50 s, T_eq = 24 °C);
- DoorSign samples export: `--format doorsign` (`role,timestamp,temperature_c,door_state`;
  indoor rows selected automatically, see `data/real_aug20_smoketest.csv`).

Outputs (units: °C, s, 1/s):

- console report with k, tau = 1/k, parameter standard errors;
- fit plot and residual plot PNGs;
- `--json` result file with the schema below.

### Result schema

```json
{
  "model": "T_in(t) = T_eq + A*exp(-k*t)",
  "units": {"temperature": "degC", "time": "s", "k": "1/s", "tau": "s"},
  "recovery_interval": {"start_s": 60.0, "end_s": 475.0},
  "n_samples": 84,
  "parameters": {
    "t_eq_c": {"value": 24.0, "stderr": 0.003, "ci95": [23.99, 24.01]},
    "amplitude_c": {"value": -1.49, "stderr": 0.011, "ci95": ["...", "..."]},
    "k_per_s": {"value": 0.0197, "stderr": 0.00025, "ci95": ["...", "..."]},
    "tau_s": {"value": 50.7, "stderr": 0.66}
  },
  "fit_quality": {"rmse_c": 0.018, "r_squared": 0.997},
  "outputs": {"fit_plot": "...", "residual_plot": "..."},
  "claim_note": "Fit describes empirical relaxation for this instrumented setup only. No causality claim; no energy-saving claim."
}
```

`tau_s.stderr` is propagated as `sigma_k / k²`. Uncertainty is estimable only
when the covariance is well conditioned; treat ± values as 1-sigma.

## Cumulative thermal disturbance (offline)

```bash
python analysis/thermal_disturbance.py exported.csv --baseline 24.0
```

Must stay in agreement with the web definitions in
`docs/PHYSICS_METRICS.md` (checked by `npm run test:physics`).

## Validation

```bash
bash analysis/run_validation.sh
```

Runs: example fit with ground-truth assertions (k, tau, T_eq within 3 sigma;
R² > 0.98; plots and units present), a real-export format smoke test, and the
declared-interval guard rail.

## Real trials

No genuine closed-door recovery trial exists in the recorded data yet; the
first real trials come from executing `docs/EXPERIMENT_PROTOCOL.md` with the
hardware installed on-site. Export each condition's samples CSV from the
dashboard Experiments panel and fit each trial's declared recovery interval.

Do not fit a recovery model blindly across door-open and recovery periods.
Define the recovery window explicitly.
