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

const COLORS = { indoor: "#16233a", outdoor: "#0fae9e", delta: "#ff4655" };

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
    <section className="mt-4">
      <div className="rounded-none border border-[#0f1923]/15 bg-white p-5 shadow-[0_1px_3px_rgba(15,25,35,0.08)]">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#5a6470]">
            <span className="inline-block h-3 w-1 bg-[#ff4655]" aria-hidden="true" />
            History
          </h2>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            {RANGES.map((r) => (
              <button
                key={r.minutes}
                onClick={() => setMinutes(r.minutes)}
                className={`px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] ${minutes === r.minutes ? "bg-[#ff4655] text-white" : "border border-[#0f1923]/25 text-[#0f1923] hover:bg-[#ece8e1]"}`}
              >
                {r.label}
              </button>
            ))}
            <button
              onClick={() => setShowDelta((v) => !v)}
              className={`px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] ${showDelta ? "bg-[#0f1923] text-white" : "border border-[#0f1923]/25 text-[#0f1923] hover:bg-[#ece8e1]"}`}
            >
              ΔT
            </button>
            <a
              href={`/api/history?minutes=${minutes}&format=csv`}
              className="border border-[#0f1923]/25 px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0f1923] hover:bg-[#ece8e1]"
            >
              Export CSV
            </a>
            <button onClick={() => setRefreshKey((k) => k + 1)} className="border border-[#0f1923]/25 px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0f1923] hover:bg-[#ece8e1]">
              refresh
            </button>
          </div>
        </div>

        {error && <div className="mt-3 border-l-4 border-[#ff4655] bg-[#ffe1e4] p-3 text-sm font-semibold text-[#b3212e]">History API error: {error}</div>}

        {data && (
          <div className="mt-3 space-y-1 text-xs font-semibold text-[#5a6470]">
            <div>
              <span className="text-[#0f1923]">{data.sample_counts.indoor}</span> indoor + <span className="text-[#0f1923]">{data.sample_counts.outdoor}</span> outdoor readings in range
              {data.sample_counts.indoor + data.sample_counts.outdoor > 0 && (
                <span className="text-[#5a6470]"> · <span className="text-[#0f1923]">{data.door_events.length}</span> door {data.door_events.length === 1 ? "event" : "events"} (amber bands)</span>
              )}
            </div>
            <div>
              ΔT line uses <span className="text-[#0f1923]">{data.sample_counts.paired}</span> matched pairs (both nodes measured within ±10 s)
              {data.sample_counts.indoor_unpaired + data.sample_counts.outdoor_unpaired > 0 && (
                <span className="text-[#9a6b1f]"> · {data.sample_counts.indoor_unpaired + data.sample_counts.outdoor_unpaired} readings had no time match, so no ΔT for them (a node was offline or clocks drifted)</span>
              )}
            </div>
            {data.truncated && <div className="text-[#9a6b1f]">Large range: only the newest {data.row_limit} readings fetched - narrow the window to see everything.</div>}
            {data.decimated && (
              <div className="text-[#9a6b1f]">
                Dense data: chart shows {data.display_row_limit ?? 4000} sampled points of {data.sample_counts.indoor + data.sample_counts.outdoor} - brief spikes may look smaller. <span className="text-[#0f1923]">Export CSV</span> keeps every reading.
              </div>
            )}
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
            <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#5a6470]">Door events in range</h3>
            <ul className="mt-2 grid gap-x-8 gap-y-1 text-sm font-semibold text-[#0f1923] sm:grid-cols-2">
              {data.door_events.slice(0, 12).map((e, i) => (
                <li key={i} className="flex items-center justify-between gap-3 border-b border-[#0f1923]/10 py-1">
                  <span className="font-mono text-xs">
                    {new Date(e.opened_at).toLocaleTimeString()} → {e.closed_at ? new Date(e.closed_at).toLocaleTimeString() : "open"}
                  </span>
                  <span className="text-xs uppercase tracking-[0.1em] text-[#5a6470]">
                    {e.duration_s === null ? "ongoing" : `${e.duration_s.toFixed(1)} s`}
                    {(e.start_unknown || e.end_truncated) && <span className="ml-1 text-[#ff4655]">partial</span>}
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
