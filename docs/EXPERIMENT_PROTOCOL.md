# Controlled Experiment Protocol

This is the operating procedure for producing comparable, auditable trials.
The dashboard Experiments panel and `/api/experiments` implement the workflow;
this document is the checklist the operator follows.

## Definitions

- **Condition**: one fixed experimental setting, at minimum a planned
  door-open duration (e.g. `open30s`). Identified by `condition_code`
  (`[A-Za-z0-9._-]`, chosen before starting).
- **Trial**: one repetition of a condition. Created with **Start trial**,
  finished with **End trial**. `experiment_code` is assigned automatically as
  `<condition_code>-tNN`.
- **Core requirement**: **at least 5 trials per condition** before any
  cross-trial comparison is reported. The API marks a condition `complete`
  only at 5+ trials.

## Pre-trial checklist (every trial)

1. Sensor placement unchanged and documented (positions marked physically).
2. Door closed and indoor environment **stabilized**: wait until ΔT has no
   obvious trend for at least 2 minutes (the 120 s baseline window is the
   reference).
3. Node A and Node B both ONLINE on the dashboard (green) with NTP synced and
   no clock warning.
4. Note anything unusual (weather change, open window, people, HVAC) in the
   trial notes - before starting.

## During the trial

1. **Start trial** on the dashboard at the moment the stabilization window
   ends.
2. Open the door for the planned duration (use a timer; the planned duration
   was entered at trial start).
3. Close the door. Keep the area still for the full recovery window
   (900 s analysis horizon).
4. Do not reboot or move the nodes mid-trial.
5. If something goes wrong (door reopened, someone walked through, sensor
   glitch): **finish the trial and write the word "anomaly" in the notes**.
   Anomalous trials are preserved and flagged, never deleted. Excluded trials
   must be labeled with the exclusion decision in analysis, not removed.

## End of trial

1. **End trial** after the recovery window (at least ~15 min after door close
   for the default 900 s horizon).
2. The system records `ended_at` and computes:
   - actual door-open duration (from door events inside the trial window),
   - initial ΔT (mean paired ΔT over the 120 s before `started_at`),
   - baseline, peak amplitude, D_T, recovery time (per
     `docs/PHYSICS_METRICS.md`).

## Export

Per condition, from the Experiments panel:

- **trials CSV** - one row per trial with all metadata and derived metrics
  (planned vs actual duration, initial ΔT, D_T, recovery, anomaly flag).
- **samples CSV** - every raw reading inside the trial windows, each row
  carrying `experiment_code`, `condition_code`, `trial_index` so raw data
  never loses its trial label.

Fitting in S15 uses these exports; no timestamp reconstruction by hand.

## Claim boundary

D_T and recovery parameters describe thermal disturbance for this
instrumented setup only. No energy-saving claims (see
`docs/PHYSICS_AND_EXPERIMENT.md`).
