"use client";

import { useEffect, useState } from "react";

type Metrics = {
  opened_at: string;
  closed_at: string | null;
  duration_s: number | string | null;
  baseline_c: number | string | null;
  baseline_samples: number;
  peak_amplitude_c: number | string | null;
  d_t_c_s: number | string | null;
  recovery_time_s: number | string | null;
  recovery_reached: boolean;
  analysis_samples: number;
  notes: string[];
};

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

type MetricsResponse = {
  ok: boolean;
  params: { baselineWindowS: number; recoveryHorizonS: number; recoveryFraction: number };
  event_count: number;
  metrics: Metrics[];
};

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function PhysicsMetricsView() {
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const res = await fetch("/api/metrics?minutes=1440", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as MetricsResponse;
        if (mounted) {
          setData(json);
          setError(null);
        }
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : "Failed to load metrics");
      }
    }
    load();
    const id = window.setInterval(load, 30000);
    return () => { mounted = false; window.clearInterval(id); };
  }, []);

  const latest = data?.metrics.find((m) => m.closed_at !== null && m.d_t_c_s !== null) ?? null;
  const latestDuration = latest ? num(latest.duration_s) : null;
  const latestBaseline = latest ? num(latest.baseline_c) : null;
  const latestPeak = latest ? num(latest.peak_amplitude_c) : null;
  const latestDT = latest ? num(latest.d_t_c_s) : null;
  const latestRecovery = latest ? num(latest.recovery_time_s) : null;

  return (
    <section className="mt-4">
      <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Physics metrics · latest closed door event</h2>
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">Metrics API error: {error}</p>}
        {!error && !data && <p className="mt-3 text-sm text-zinc-500">Loading metrics…</p>}
        {data && !latest && (
          <p className="mt-3 text-sm text-zinc-500">No completed door event with computable metrics in the last 24 h.</p>
        )}
        {data && latest && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Metric label="Door-open duration" value={latestDuration === null ? "--" : `${latestDuration.toFixed(1)} s`} />
              <Metric label="Baseline T_in" value={latestBaseline === null ? "--" : `${latestBaseline.toFixed(2)} °C`} />
              <Metric label="Peak |ΔT_in|" value={latestPeak === null ? "--" : `${latestPeak.toFixed(2)} °C`} />
              <Metric label="Thermal disturbance D_T" value={latestDT === null ? "--" : `${latestDT.toFixed(0)} °C·s`} />
            </div>
            <div className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
              Recovery:{" "}
              {latest.recovery_reached
                ? `${latestRecovery?.toFixed(1)} s to within ${Math.round((data.params.recoveryFraction ?? 0) * 100)}% of peak`
                : "not reached inside the analysis window"}
            </div>
            <div className="mt-1 text-xs text-zinc-500">
              Event {fmtTime(latest.opened_at)}–{latest.closed_at ? fmtTime(latest.closed_at) : "?"} · baseline = mean of {latest.baseline_samples} pre-event samples ({data.params.baselineWindowS} s window) · D_T by trapezoidal integration over {latest.analysis_samples} samples, horizon {data.params.recoveryHorizonS} s · definitions in docs/PHYSICS_METRICS.md
            </div>
            {latest.notes.length > 0 && (
              <div className="mt-2 text-xs text-amber-600 dark:text-amber-400">{latest.notes.join(" · ")}</div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}
