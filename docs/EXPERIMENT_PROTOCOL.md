# Controlled Experiment Protocol

## Core factors

Primary independent variables:

- door-open duration: begin with 2 s, 5 s, 10 s, 20 s, and 40 s;
- actual initial indoor-outdoor temperature difference;
- optional later contextual factor: weather/airflow condition.

## Required controls

Keep sensor placement, door geometry, starting enclosure state, and sampling interval fixed within a comparison set.

## Repetition

Run at least 5 trials per core condition. Eight to ten is preferable when time allows.

## Per-trial procedure

1. Verify both nodes are online and their timestamps are healthy.
2. Wait for a stable pre-event baseline.
3. Record the experiment/trial identifier and actual initial Delta T.
4. Open the door and keep it open for the planned interval.
5. Close the door and continue recording through recovery.
6. Record anomalies rather than deleting them.
7. Export or label the trial before starting the next one.

## Analysis boundary

The baseline and recovery-window definitions must be fixed before comparing conditions. Any exclusion rule must be written before aggregate statistics are computed.
