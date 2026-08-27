"use client";

import { useEffect, useState } from "react";
import HistoryChart, { type EventBand } from "./HistoryChart";
type HistoryRow = {
  device_id: string;
  role: "INDOOR" | "OUTDOOR";
  ts: string;
  temperature_c: number;
  humidity_pct: number;
  pressure_hpa: number;
  door_state: "OPEN" | "CLOSED" | null;
};

type HistoryResponse = {
  ok: boolean;
  minutes: number | null;
  sample_counts: {
    indoor: number;
    outdoor: number;
    paired: number;
    indoor_unpaired: number;
    outdoor_unpaired: number;
  };
  truncated: boolean;
  decimated?: boolean;
  row_limit: number;
  display_row_limit?: number;
  rows: HistoryRow[];
  delta_t: { ts: string; delta_t_c: number; skew_s: number }[];
  door_events: { opened_at: string; closed_at: string | null; duration_s: number | null; start_unknown: boolean; end_truncated: boolean }[];
};

const RANGES = [
  { label: "15 min", minutes: 15 },
  { label: "1 h", minutes: 60 },
  { label: "24 h", minutes: 1440 },
];

const COLORS = { indoor: "#2563eb", outdoor: "#059669", delta: "#dc2626" };

export default function HistoryView() {
  const [minutes, setMinutes] = useState(60);
  const [showDelta, setShowDelta] = useState(true);
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const res = await fetch(`/api/history?minutes=${minutes}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as HistoryResponse;
        if (mounted) {
          setData(json);
          setError(null);
        }
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : "Failed to load history");
      }
    }
    load();
    return () => { mounted = false; };
  }, [minutes, refreshKey]);

  const indoorSeries = (data?.rows ?? []).filter((r) => r.role === "INDOOR").map((r) => ({ t: new Date(r.ts).getTime(), v: Number(r.temperature_c) }));
  const outdoorSeries = (data?.rows ?? []).filter((r) => r.role === "OUTDOOR").map((r) => ({ t: new Date(r.ts).getTime(), v: Number(r.temperature_c) }));
  const deltaSeries = (data?.delta_t ?? []).map((d) => ({ t: new Date(d.ts).getTime(), v: d.delta_t_c }));
  const bands: EventBand[] = (data?.door_events ?? []).map((e) => ({
    openedAt: new Date(e.opened_at).getTime(),
    closedAt: e.closed_at ? new Date(e.closed_at).getTime() : null,
    startUnknown: e.start_unknown,
    endTruncated: e.end_truncated,
  }));

  const series = [
    { name: "T indoor (°C)", color: COLORS.indoor, points: indoorSeries },
    { name: "T outdoor (°C)", color: COLORS.outdoor, points: outdoorSeries },
    ...(showDelta ? [{ name: "ΔT (°C)", color: COLORS.delta, points: deltaSeries }] : []),
  ];

  const totalPoints = indoorSeries.length + outdoorSeries.length + (showDelta ? deltaSeries.length : 0);
  const bucketed = totalPoints > 900;

  return (
    <section className="mt-6">
      <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">History</h2>
          <div className="flex flex-wrap items-center gap-2">
            {RANGES.map((r) => (
              <button
                key={r.minutes}
                onClick={() => setMinutes(r.minutes)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${minutes === r.minutes ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"}`}
              >
                {r.label}
              </button>
            ))}
            <button
              onClick={() => setShowDelta((v) => !v)}
              className={`rounded-full px-3 py-1 text-sm font-medium ${showDelta ? "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"}`}
            >
              ΔT
            </button>
            <a
              href={`/api/history?minutes=${minutes}&format=csv`}
              className="rounded-full bg-zinc-100 px-3 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
            >
              Export CSV
            </a>
            <button onClick={() => setRefreshKey((k) => k + 1)} className="rounded-full bg-zinc-100 px-3 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300">
              refresh
            </button>
          </div>
        </div>

        {error && <div className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/20 dark:text-red-200">History API error: {error}</div>}

        {data && (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-500">
            <span>{data.sample_counts.indoor} indoor · {data.sample_counts.outdoor} outdoor samples</span>
            <span>{data.sample_counts.paired} paired for ΔT (±10 s tolerance)</span>
            {(data.sample_counts.indoor_unpaired > 0 || data.sample_counts.outdoor_unpaired > 0) && (
              <span className="text-amber-600 dark:text-amber-400">{data.sample_counts.indoor_unpaired} indoor + {data.sample_counts.outdoor_unpaired} outdoor unpaired (retained, not shown in ΔT)</span>
            )}
            {data.truncated && <span className="text-amber-600 dark:text-amber-400">Range truncated at {data.row_limit} rows - narrow the window for full data</span>}
            {data.decimated && (
              <span className="text-amber-600 dark:text-amber-400">
                Chart decimated to {data.display_row_limit ?? 4000} display points (full {data.sample_counts.indoor + data.sample_counts.outdoor} samples fetched) - short excursions may flatten; Export CSV keeps every raw sample
              </span>
            )}
            <span>{data.door_events.length} door events</span>
          </div>
        )}

        <div className="mt-4">
          <HistoryChart
            series={series}
            events={bands}
            yLabel="°C"
            bucketNote={bucketed ? "Dense ranges draw per-pixel min–max buckets: short excursions keep their full amplitude. Export CSV for raw samples." : undefined}
          />
        </div>

        {data && data.door_events.length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Door events in range</h3>
            <ul className="mt-2 grid gap-x-8 gap-y-1 text-sm text-zinc-600 sm:grid-cols-2 dark:text-zinc-400">
              {data.door_events.slice(0, 12).map((e, i) => (
                <li key={i} className="flex items-center justify-between gap-3 border-b border-zinc-100 py-1 dark:border-zinc-800">
                  <span className="font-mono text-xs">
                    {new Date(e.opened_at).toLocaleTimeString()} → {e.closed_at ? new Date(e.closed_at).toLocaleTimeString() : "open"}
                  </span>
                  <span>
                    {e.duration_s === null ? "ongoing" : `${e.duration_s.toFixed(1)} s`}
                    {(e.start_unknown || e.end_truncated) && <span className="ml-1 text-amber-600 dark:text-amber-400">partial</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
