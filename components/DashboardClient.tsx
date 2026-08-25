"use client";

import { useEffect, useMemo, useState } from "react";
import HistoryView from "./HistoryView";
import PhysicsMetricsView from "./PhysicsMetricsView";
import ExperimentsView from "./ExperimentsView";

type Reading = {
  device_id: string;
  role: "INDOOR" | "OUTDOOR";
  captured_at: string | null;
  received_at: string;
  temperature_c: number;
  humidity_pct: number;
  pressure_hpa: number;
  door_state: "OPEN" | "CLOSED" | null;
  rssi_dbm: number | null;
};

type NodeHealth = {
  device_id: string;
  role: "INDOOR" | "OUTDOOR";
  label: string;
  status: "ONLINE" | "STALE" | "OFFLINE" | "UNSEEN";
  last_seen: string | null;
  seconds_since_seen: number | null;
  rssi_dbm: number | null;
  ntp_synced: boolean | null;
  clock_skew_s: number | null;
  clock_warning: string | null;
};

type DoorEvent = {
  opened_at: string;
  closed_at: string | null;
  duration_s: number | null;
  start_unknown: boolean;
  end_truncated: boolean;
};

type Latest = {
  ok: boolean;
  now: string;
  devices: NodeHealth[];
  indoor: Reading | null;
  outdoor: Reading | null;
  delta_t_c: number | null;
};

const statusStyle: Record<NodeHealth["status"], string> = {
  ONLINE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  STALE: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  OFFLINE: "bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300",
  UNSEEN: "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400",
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function formatLastSeen(seconds: number | null): string {
  if (seconds === null) return "never";
  if (seconds < 60) return `${Math.round(seconds)} s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
}

function formatEventTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function DashboardClient() {
  const [data, setData] = useState<Latest | null>(null);
  const [events, setEvents] = useState<DoorEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdateMs, setLastUpdateMs] = useState<number | null>(null);
  const [clientNow, setClientNow] = useState(0);
  const intervalMs = Number(process.env.NEXT_PUBLIC_POLL_INTERVAL_MS ?? 5000);

  useEffect(() => {
    const tick = window.setInterval(() => setClientNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [latestRes, eventsRes] = await Promise.all([
          fetch("/api/latest", { cache: "no-store" }),
          fetch("/api/events?minutes=1440", { cache: "no-store" }),
        ]);
        if (!latestRes.ok) throw new Error(`latest HTTP ${latestRes.status}`);
        const latestJson = (await latestRes.json()) as Latest;
        const eventsJson = eventsRes.ok ? (await eventsRes.json()) as { events: DoorEvent[] } : { events: [] };
        if (mounted) {
          setData(latestJson);
          setEvents(eventsJson.events.slice(0, 8));
          setError(null);
          setLastUpdateMs(Date.now());
        }
      } catch (e) {
        if (mounted) setError(e instanceof Error ? e.message : "Failed to load");
      }
    }
    load();
    const id = window.setInterval(load, Math.max(2000, intervalMs));
    return () => { mounted = false; window.clearInterval(id); };
  }, [intervalMs]);

  const secondsSinceUpdate = lastUpdateMs === null || clientNow === 0 ? null : Math.max(0, (clientNow - lastUpdateMs) / 1000);

  const risk = useMemo(() => {
    if (!data?.indoor || !data.outdoor) return "WAITING";
    const absDelta = Math.abs(data.delta_t_c ?? 0);
    if (data.indoor.door_state === "CLOSED") return "STABLE";
    if (absDelta < 2) return "LOW";
    if (absDelta <= 5) return "MODERATE";
    return "HIGH";
  }, [data]);

  return (
    <main className="mx-auto max-w-6xl p-6 md:p-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-zinc-500">DoorSign Physics Project</p>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Thermal Disturbance Dashboard</h1>
          <p className="mt-2 max-w-3xl text-zinc-600 dark:text-zinc-400">Indoor Node A and Outdoor Node B report independently over Wi-Fi. PostgreSQL is the source of truth.</p>
        </div>
        <div className="text-sm text-zinc-500">
          {error ? (
            <span className="rounded-full bg-red-100 px-3 py-1 font-semibold text-red-700 dark:bg-red-950/40 dark:text-red-300">API error</span>
          ) : secondsSinceUpdate === null ? (
            "loading…"
          ) : (
            <>updated {formatLastSeen(secondsSinceUpdate)} · polling every {Math.round(intervalMs / 1000)} s</>
          )}
        </div>
      </div>

      {error && <div className="mb-6 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-700 dark:bg-red-950/20 dark:text-red-200">Dashboard API error: {error}. Check PostgreSQL and run migrations.</div>}

      <div className="grid gap-4 md:grid-cols-2">
        {data?.devices.map((d) => (
          <Card key={d.device_id} title={d.label}>
            <div className="flex flex-wrap items-center gap-3">
              <span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusStyle[d.status]}`}>{d.status}</span>
              <span className="text-sm text-zinc-500">last seen {formatLastSeen(d.seconds_since_seen)}</span>
              {d.rssi_dbm !== null && <span className="text-sm text-zinc-500">RSSI {d.rssi_dbm} dBm</span>}
            </div>
            {d.clock_warning && (
              <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                Clock: {d.clock_warning}
              </div>
            )}
            {!d.clock_warning && d.clock_skew_s !== null && (
              <div className="mt-3 text-sm text-zinc-500">Clock: NTP synced, capture/receive skew {d.clock_skew_s} s</div>
            )}
            {d.role === "INDOOR" && data?.indoor && (
              <div className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">Door: {data.indoor.door_state ?? "--"} · T {Number(data.indoor.temperature_c).toFixed(2)} °C</div>
            )}
            {d.role === "OUTDOOR" && data?.outdoor && (
              <div className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">T {Number(data.outdoor.temperature_c).toFixed(2)} °C</div>
            )}
            {d.status === "UNSEEN" && <div className="mt-3 text-sm text-zinc-500">No reading has ever been received for this node.</div>}
          </Card>
        ))}
        {!data && (
          <Card title="Devices"><p className="text-zinc-500">Loading device health…</p></Card>
        )}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Card title="Door state"><div className="text-3xl font-semibold">{data?.indoor?.door_state ?? "--"}</div><div className="mt-1 text-sm text-zinc-500">Indoor Node A</div></Card>
        <Card title="Delta T"><div className="text-3xl font-semibold">{data?.delta_t_c == null ? "--" : `${data.delta_t_c.toFixed(2)} °C`}</div><div className="mt-1 text-sm text-zinc-500">T_in - T_out (latest pair)</div></Card>
        <Card title="Experimental status"><div className="text-3xl font-semibold">{risk}</div><div className="mt-1 text-sm text-zinc-500">Starter transparent rule</div></Card>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {[data?.indoor, data?.outdoor].map((r, i) => (
          <Card key={i} title={i === 0 ? "Indoor Node A" : "Outdoor Node B"}>
            {r ? (
              <div className="grid grid-cols-3 gap-3">
                <Metric label="Temperature" value={`${Number(r.temperature_c).toFixed(2)} °C`} />
                <Metric label="Humidity" value={`${Number(r.humidity_pct).toFixed(1)} %`} />
                <Metric label="Pressure" value={`${Number(r.pressure_hpa).toFixed(1)} hPa`} />
              </div>
            ) : (
              <p className="text-zinc-500">No reading yet.</p>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-4">
        <Card title="Recent door events (24 h)">
          {events.length === 0 ? (
            <p className="text-zinc-500">{data?.indoor ? "No door events recorded in the last 24 hours." : "Door events appear once readings exist."}</p>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {events.map((e, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="font-mono text-zinc-600 dark:text-zinc-400">
                    {formatEventTime(e.opened_at)} → {e.closed_at ? formatEventTime(e.closed_at) : "still open"}
                  </span>
                  <span className="text-zinc-500">
                    {e.duration_s === null ? "ongoing" : `${e.duration_s.toFixed(1)} s`}
                    {e.start_unknown && " · start not observed"}
                    {e.end_truncated && " · truncated by reboot"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <PhysicsMetricsView />
      <ExperimentsView />
      <HistoryView />

      <div className="mt-6 text-sm text-zinc-500">Model overlays and experiment views arrive in later BigBang sessions.</div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="mt-1 text-lg font-medium">{value}</div>
    </div>
  );
}
