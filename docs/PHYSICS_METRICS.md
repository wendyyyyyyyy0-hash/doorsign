# Physics Metrics Definitions

These definitions are binding for the web implementation (`lib/physics.ts`,
`GET /api/metrics`) and the offline analysis layer. Any change must update both
and be re-verified against `scripts/test_physics.mjs`.

## Units

- Temperature: °C. Time: seconds (s). Thermal disturbance: **°C·s**.

## Per-event metrics

For a door event with `opened_at` (and `closed_at` when observed), computed on
indoor Node A samples `T_in(t)`:

### Baseline

`T_baseline` is a **constant**: the arithmetic mean of indoor samples with
timestamps in `[opened_at - baselineWindowS, opened_at)`.
Default `baselineWindowS = 120`.

- If no samples exist in the window, the baseline is `null` and all dependent
  metrics are `null` (never zero, never substituted).
- A constant pre-event mean is the committed definition for trial comparison.
  Time-varying baselines remain an offline research option, not part of the
  contract.

### Peak amplitude

`peak_amplitude_c = max |T_in(t) - T_baseline|` over the analysis interval.

### Analysis interval

`[opened_at, min(closed_at + recoveryHorizonS, window end)]`,
default `recoveryHorizonS = 900`. For an event still open, the interval runs
to the window end and recovery time is undefined.

### Thermal disturbance D_T

Trapezoidal integral of the absolute deviation:

```
D_T = ∫ |T_in(t) - T_baseline| dt   [°C·s], over the analysis interval
```

- Integration runs over the samples inside the interval (trapezoidal rule on
  consecutive samples); boundaries are not extrapolated.
- Requires at least two samples inside the interval, otherwise `null`.
- This matches `analysis/thermal_disturbance.py`
  (`np.trapezoid(|T_in - baseline|, t)`), which is the offline reference.

### Recovery time

```
recovery_time_s = t_recovered - closed_at
```

where `t_recovered` is the first sample time after `closed_at` with
`|T_in(t) - T_baseline| <= recoveryFraction * peak_amplitude_c`
(default `recoveryFraction = 0.1`).

- The criterion is **relative to the event's own peak amplitude**; it is not a
  universal temperature threshold and implies no universal time constant.
- `recovery_reached = false` (and `recovery_time_s = null`) when the criterion
  is not met inside the analysis interval. Unreached recovery is reported, not
  hidden.

## Parameters

| Parameter | Default | Meaning |
|---|---|---|
| `baselineWindowS` | 120 | pre-event window for the constant baseline |
| `recoveryHorizonS` | 900 | analysis interval length after door close |
| `recoveryFraction` | 0.1 | fraction of peak amplitude defining recovery |

`GET /api/metrics` returns the parameters used with every response.

## Reproducibility

- `npm run test:physics` checks hand-calculated synthetic cases and
  cross-validates one real stored event against
  `analysis/thermal_disturbance.py`.
- Claim boundary (unchanged): the system measures thermal disturbance; it does
  not claim energy savings.
