# Data Processing Specification

## Door events

Door events are derived from Node A transitions:

- start: CLOSED -> OPEN;
- end: OPEN -> CLOSED;
- duration: close timestamp minus open timestamp.

A reboot while the door is open creates an incomplete event and must be labeled rather than silently merged.

## Pairing indoor and outdoor samples

The two ESP32-C3 nodes are independent and will not POST at exactly the same time. For each indoor sample, select the nearest outdoor sample within a configurable maximum time skew. Preserve the skew as metadata. If no outdoor sample is close enough, leave the pair incomplete.

## Derived quantities

For valid paired samples:

\[
\Delta T = T_{in} - T_{out}
\]

Thermal disturbance is integrated over a declared event/recovery interval relative to a declared indoor baseline.

## Clock diagnostics

Track both device `captured_at` and server `received_at`. Large or changing skew is a data-quality warning, not a reason to rewrite timestamps invisibly.
