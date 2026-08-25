import type { DoorEvent } from "@/lib/events";

export type PhysicsParams = {
  baselineWindowS: number;
  recoveryHorizonS: number;
  recoveryFraction: number;
};

export const DEFAULT_PHYSICS_PARAMS: PhysicsParams = {
  baselineWindowS: 120,
  recoveryHorizonS: 900,
  recoveryFraction: 0.1,
};

export type TimedTemperature = { ts: number; temperature_c: number };

export type EventMetrics = {
  opened_at: string;
  closed_at: string | null;
  duration_s: number | null;
  baseline_c: number | null;
  baseline_samples: number;
  peak_amplitude_c: number | null;
  d_t_c_s: number | null;
  analysis_start: string | null;
  analysis_end: string | null;
  analysis_samples: number;
  recovery_time_s: number | null;
  recovery_reached: boolean;
  notes: string[];
};

/**
 * Physics metrics for one door event. All definitions are mirrored in
 * docs/PHYSICS_METRICS.md and by analysis/thermal_disturbance.py (offline
 * reference); both must stay in agreement.
 *
 * - Baseline: constant, equal to the mean of indoor samples inside
 *   [opened_at - baselineWindowS, opened_at). Null when no samples exist there.
 * - Peak amplitude: max |T_in - baseline| over the analysis interval.
 * - D_T: trapezoidal integral of |T_in(t) - baseline| in °C·s over the
 *   analysis interval [opened_at, min(closed_at + recoveryHorizonS, window
 *   end)]. Integration runs over the samples inside the interval.
 * - Recovery time: seconds from closed_at until |T_in - baseline| first stays
 *   <= recoveryFraction * peak amplitude. Relative criterion, not a universal
 *   temperature threshold. Null when not reached inside the interval.
 */
export function computeEventMetrics(
  event: Pick<DoorEvent, "opened_at" | "closed_at" | "duration_s">,
  indoor: TimedTemperature[],
  windowEndMs: number,
  params: PhysicsParams = DEFAULT_PHYSICS_PARAMS,
): EventMetrics {
  const notes: string[] = [];
  const openedMs = new Date(event.opened_at).getTime();
  const closedMs = event.closed_at ? new Date(event.closed_at).getTime() : null;

  const sorted = [...indoor].sort((a, b) => a.ts - b.ts);

  const baselineSamples = sorted.filter(
    (s) => s.ts >= openedMs - params.baselineWindowS * 1000 && s.ts < openedMs,
  );
  const baseline =
    baselineSamples.length > 0
      ? baselineSamples.reduce((sum, s) => sum + s.temperature_c, 0) / baselineSamples.length
      : null;
  if (baseline === null) notes.push("no pre-event samples inside the baseline window");

  const analysisStartMs = openedMs;
  const analysisEndCapMs = Math.min(
    closedMs !== null ? closedMs + params.recoveryHorizonS * 1000 : windowEndMs,
    windowEndMs,
  );
  const analysisSamples = sorted.filter(
    (s) => s.ts >= analysisStartMs && s.ts <= analysisEndCapMs,
  );

  let dT: number | null = null;
  let peak: number | null = null;
  if (baseline !== null && analysisSamples.length >= 2) {
    let area = 0;
    peak = 0;
    for (let i = 0; i < analysisSamples.length; i++) {
      const amp = Math.abs(analysisSamples[i].temperature_c - baseline);
      if (amp > peak) peak = amp;
      if (i > 0) {
        const t0 = analysisSamples[i - 1].ts;
        const t1 = analysisSamples[i].ts;
        const a0 = Math.abs(analysisSamples[i - 1].temperature_c - baseline);
        area += ((a0 + amp) / 2) * ((t1 - t0) / 1000);
      }
    }
    dT = Math.round(area * 1000) / 1000;
  } else if (baseline !== null) {
    notes.push("fewer than two analysis samples; D_T not computed");
  }

  let recoveryTimeS: number | null = null;
  let recoveryReached = false;
  if (baseline !== null && peak !== null && peak > 0 && closedMs !== null) {
    const threshold = params.recoveryFraction * peak;
    const post = analysisSamples.filter((s) => s.ts >= closedMs);
    let firstUnder: number | null = null;
    for (const s of post) {
      if (Math.abs(s.temperature_c - baseline) <= threshold) {
        firstUnder = s.ts;
        break;
      }
    }
    if (firstUnder !== null) {
      recoveryReached = true;
      recoveryTimeS = Math.round(((firstUnder - closedMs) / 1000) * 100) / 100;
    } else {
      notes.push("recovery criterion not reached inside the analysis interval");
    }
  } else if (closedMs === null) {
    notes.push("event still open; recovery time undefined");
  }

  return {
    opened_at: event.opened_at,
    closed_at: event.closed_at,
    duration_s: event.duration_s,
    baseline_c: baseline === null ? null : Math.round(baseline * 1000) / 1000,
    baseline_samples: baselineSamples.length,
    peak_amplitude_c: peak === null ? null : Math.round(peak * 1000) / 1000,
    d_t_c_s: dT,
    analysis_start: analysisSamples.length > 0 ? new Date(analysisStartMs).toISOString() : null,
    analysis_end: analysisSamples.length > 0 ? new Date(analysisEndCapMs).toISOString() : null,
    analysis_samples: analysisSamples.length,
    recovery_time_s: recoveryTimeS,
    recovery_reached: recoveryReached,
    notes,
  };
}
