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

type MetricsResponse = {
  ok: boolean;
  params: { baselineWindowS: number; recoveryHorizonS: number; recoveryFraction: number };
  event_count: number;
  metrics: Metrics[];
};

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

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
      <div className="rounded-none border border-[#0f1923]/15 bg-white p-5 shadow-[0_1px_3px_rgba(15,25,35,0.08)]">
        <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#5a6470]">
          <span className="inline-block h-3 w-1 bg-[#ff4655]" aria-hidden="true" />
          Physics metrics · latest closed door event
        </h2>
        {error && <p className="mt-3 text-sm font-semibold text-[#b3212e]">Metrics API error: {error}</p>}
        {!error && !data && <p className="mt-3 text-sm text-[#5a6470]">Loading metrics…</p>}
        {data && !latest && (
          <p className="mt-3 text-sm text-[#5a6470]">No completed door event with computable metrics in the last 24 h.</p>
        )}
        {data && latest && (
          <>
            <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Door-open duration" value={latestDuration === null ? "--" : `${latestDuration.toFixed(1)} s`} />
              <Metric label="Baseline T_in" value={latestBaseline === null ? "--" : `${latestBaseline.toFixed(2)} °C`} />
              <Metric label="Peak |ΔT_in|" value={latestPeak === null ? "--" : `${latestPeak.toFixed(2)} °C`} />
              <Metric label="Thermal disturbance D_T" value={latestDT === null ? "--" : `${latestDT.toFixed(0)} °C·s`} />
            </div>
            <div className="mt-3 text-sm font-semibold text-[#0f1923]">
              Recovery:{" "}
              {latest.recovery_reached
                ? `${latestRecovery?.toFixed(1)} s to within ${Math.round((data.params.recoveryFraction ?? 0) * 100)}% of peak`
                : "not reached inside the analysis window"}
            </div>
            <div className="mt-1 text-xs font-semibold uppercase tracking-[0.1em] text-[#5a6470]">
              Event {fmtTime(latest.opened_at)}–{latest.closed_at ? fmtTime(latest.closed_at) : "?"} · baseline = mean of {latest.baseline_samples} pre-event samples ({data.params.baselineWindowS} s window) · D_T by trapezoidal integration over {latest.analysis_samples} samples, horizon {data.params.recoveryHorizonS} s · definitions in docs/PHYSICS_METRICS.md
            </div>
            {latest.notes.length > 0 && (
              <div className="mt-2 text-xs font-semibold text-[#9a6b1f]">{latest.notes.join(" · ")}</div>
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
      <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#5a6470]">{label}</div>
      <div className="mt-1 text-xl font-black text-[#0f1923]">{value}</div>
    </div>
  );
}
