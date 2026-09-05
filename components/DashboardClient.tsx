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
  ONLINE: "bg-[#d8f5ef] text-[#0a7d6f]",
  STALE: "bg-[#fdeeda] text-[#9a6b1f]",
  OFFLINE: "bg-[#ffe1e4] text-[#b3212e]",
  UNSEEN: "bg-[#e6e3dd] text-[#5a6470]",
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-none border border-[#0f1923]/15 bg-white p-5 shadow-[0_1px_3px_rgba(15,25,35,0.08)]">
      <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#5a6470]">
        <span className="inline-block h-3 w-1 bg-[#ff4655]" aria-hidden="true" />
        {title}
      </h2>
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
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 md:px-8 md:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 md:mb-8">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-[#ff4655]">DoorSign Physics Project</p>
          <h1 className="mt-1 text-3xl font-black uppercase leading-none tracking-tight text-[#0f1923] sm:text-4xl md:text-5xl">
            Thermal Disturbance <span className="text-[#ff4655]">Dashboard</span>
          </h1>
          <p className="mt-2 hidden max-w-3xl text-sm text-[#5a6470] sm:block">Indoor Node A and Outdoor Node B report independently over Wi-Fi. PostgreSQL is the source of truth.</p>
          <p className="mt-2 text-xs text-[#5a6470] sm:hidden">Indoor and outdoor nodes report over Wi-Fi.</p>
        </div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[#5a6470] sm:text-xs">
          {error ? (
            <span className="rounded-none bg-[#ffe1e4] px-3 py-1 text-[#b3212e]">API error</span>
          ) : secondsSinceUpdate === null ? (
            "loading…"
          ) : (
            <>updated {formatLastSeen(secondsSinceUpdate)}<span className="hidden sm:inline"> · polling every {Math.round(intervalMs / 1000)} s</span></>
          )}
        </div>
      </div>

      {error && <div className="mb-6 border-l-4 border-[#ff4655] bg-[#ffe1e4] p-4 text-sm font-semibold text-[#b3212e]">Dashboard API error: {error}. Check PostgreSQL and run migrations.</div>}

      <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {data?.devices.map((d) => (
          <Card key={d.device_id} title={d.label}>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className={`px-3 py-1 text-xs font-bold uppercase tracking-[0.15em] ${statusStyle[d.status]}`}>{d.status}</span>
              <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#5a6470]">last seen {formatLastSeen(d.seconds_since_seen)}</span>
              {d.rssi_dbm !== null && <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#5a6470]">RSSI {d.rssi_dbm} dBm</span>}
            </div>
            {d.clock_warning && (
              <div className="mt-3 border-l-4 border-[#e0a028] bg-[#fdeeda] p-3 text-sm font-semibold text-[#9a6b1f]">
                Clock: {d.clock_warning}
              </div>
            )}
            {!d.clock_warning && d.clock_skew_s !== null && (
              <div className="mt-3 text-xs font-semibold uppercase tracking-[0.1em] text-[#5a6470]">Clock: NTP synced, capture/receive skew {d.clock_skew_s} s</div>
            )}
            {d.role === "INDOOR" && data?.indoor && (
              <div className="mt-3 text-sm font-semibold text-[#0f1923]">Door: {data.indoor.door_state ?? "--"} · T {Number(data.indoor.temperature_c).toFixed(2)} °C</div>
            )}
            {d.role === "OUTDOOR" && data?.outdoor && (
              <div className="mt-3 text-sm font-semibold text-[#0f1923]">T {Number(data.outdoor.temperature_c).toFixed(2)} °C</div>
            )}
            {d.status === "UNSEEN" && <div className="mt-3 text-sm text-[#5a6470]">No reading has ever been received for this node.</div>}
          </Card>
        ))}
        {!data && (
          <Card title="Devices"><p className="text-sm text-[#5a6470]">Loading device health…</p></Card>
        )}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4 2xl:grid-cols-3">
        <Card title="Door state">
          <div className={`text-2xl font-black uppercase sm:text-3xl lg:text-4xl ${data?.indoor?.door_state === "OPEN" ? "text-[#ff4655]" : "text-[#0f1923]"}`}>{data?.indoor?.door_state ?? "--"}</div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-[0.15em] text-[#5a6470]">Indoor Node A</div>
        </Card>
        <Card title="Delta T">
          <div className="text-2xl font-black text-[#0f1923] sm:text-3xl lg:text-4xl">{data?.delta_t_c == null ? "--" : `${data.delta_t_c.toFixed(2)} °C`}</div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-[0.15em] text-[#5a6470]">T_in - T_out (latest pair)</div>
        </Card>
        <Card title="Experimental status">
          <div className={`text-2xl font-black uppercase sm:text-3xl lg:text-4xl ${risk === "HIGH" ? "text-[#ff4655]" : "text-[#0f1923]"}`}>{risk}</div>
          <div className="mt-1 text-xs font-semibold uppercase tracking-[0.15em] text-[#5a6470]">Starter transparent rule</div>
        </Card>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
        {[data?.indoor, data?.outdoor].map((r, i) => (
          <Card key={i} title={i === 0 ? "Indoor Node A" : "Outdoor Node B"}>
            {r ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Metric label="Temperature" value={`${Number(r.temperature_c).toFixed(2)} °C`} />
                <Metric label="Humidity" value={`${Number(r.humidity_pct).toFixed(1)} %`} />
                <Metric label="Pressure" value={`${Number(r.pressure_hpa).toFixed(1)} hPa`} />
              </div>
            ) : (
              <p className="text-sm text-[#5a6470]">No reading yet.</p>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-3 sm:mt-4">
        <Card title="Recent door events (24 h)">
          {events.length === 0 ? (
            <p className="text-sm text-[#5a6470]">{data?.indoor ? "No door events recorded in the last 24 hours." : "Door events appear once readings exist."}</p>
          ) : (
            <ul className="divide-y divide-[#0f1923]/10">
              {events.map((e, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="font-mono font-semibold text-[#0f1923]">
                    {formatEventTime(e.opened_at)} → {e.closed_at ? formatEventTime(e.closed_at) : "still open"}
                  </span>
                  <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[#5a6470]">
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

      <div className="mt-6 text-xs font-semibold uppercase tracking-[0.15em] text-[#5a6470]">Model overlays arrive in later BigBang sessions.</div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#5a6470]">{label}</div>
      <div className="mt-1 text-lg font-bold text-[#0f1923]">{value}</div>
    </div>
  );
}
