# Data Processing Definitions

This document defines how raw `sensor_readings` become door events and paired
indoor/outdoor samples. The reference implementations are the pure functions in
`lib/events.ts`; `scripts/test_events.mjs` is their deterministic test suite.

## Door-event extraction (`extractDoorEvents`)

Input: indoor readings with `boot_id`, `seq`, resolved timestamp
`ts = coalesce(captured_at, received_at)`, and `door_state`.

- Readings are deduplicated by `(boot_id, seq)` and sorted by `(ts, seq)`.
- One event is produced per observed `CLOSED -> OPEN -> CLOSED` interval:
  - `opened_at` = timestamp of the first `OPEN` reading.
  - `closed_at` = timestamp of the first `CLOSED` reading after it.
  - `duration_s` = `closed_at - opened_at`.

### Failure modes and flags

- `start_unknown: true` - the interval was already open at the first reading of
  a boot (or of the data window). `duration_s` is a **lower bound**.
- `end_truncated: true` - a reboot boundary (`boot_id` change) occurred while
  the door was open. The event closes at the **last reading that still reported
  OPEN**, so `duration_s` is a **lower bound**. The post-reboot interval, if the
  door is still open, becomes a separate `start_unknown` event. Events are
  never merged across unobserved reboot gaps.
- `closed_at: null` - the door was still open at the end of the data window
  (ongoing event).

### Assumptions and limitations

- Each `boot_id` occupies one contiguous time span; interleaved boots are not
  expected from a single physical device.
- `door_state` is a **level signal sampled every 5 s** by the current firmware.
  Openings shorter than the sample interval (plus debounce) may be entirely
  invisible in the record. Experiment protocol must keep door openings long
  compared to 5 s (see `docs/EXPERIMENT_PROTOCOL.md` in S14).
- When `captured_at` is null (NTP not synced), `received_at` is used as `ts`;
  such timestamps carry server arrival jitter. Clock quality per node is
  surfaced separately by `/api/latest` (S09).

## Indoor/outdoor pairing (`pairReadings`)

- Both lists are sorted by timestamp. For each indoor reading the
  **nearest-in-time** outdoor reading is selected (two-pointer scan over the
  sorted lists).
- A pair is accepted only when `|t_indoor - t_outdoor| <= tolerance`
  (default **10 s**, inclusive). No interpolation and no extrapolation.
- One outdoor reading may serve as the nearest partner for several indoor
  readings; this is intentional so Delta T series never invent samples.
- Samples without a partner inside the tolerance are retained in
  `indoor_unmatched` / `outdoor_unmatched` instead of being dropped.
- `skew_s` is defined as `t_indoor - t_outdoor` in seconds.

## Runtime surface

- `GET /api/events?minutes=N` (default 1440, max 10080) extracts door events
  from stored readings on the fly. Derived events are always consistent with
  the raw readings table; the `door_events` database table is reserved for
  experiment-annotated event records introduced with the experiment workflow.

## Reproducibility

`npm run test:events` executes the deterministic synthetic suite (normal,
multi-event, starts-open, ends-open, reboot split, reboot-while-closed,
duplicate identities, unordered input, pairing tolerance/reuse/unmatched
cases) and must pass without a database.
