"use client";

import { useEffect, useState } from "react";

type Trial = {
  id: number;
  experiment_code: string;
  condition_code: string;
  trial_index: number;
  started_at: string;
  ended_at: string | null;
  planned_door_duration_s: number | string | null;
  actual_door_duration_s: number | string | null;
  initial_delta_t_c: number | string | null;
  d_t_c_s: number | string | null;
  recovery_time_s: number | string | null;
  anomaly: boolean;
  notes: string | null;
};

type ExperimentsResponse = {
  ok: boolean;
  required_trials_per_condition: number;
  conditions: { condition_code: string; trial_count: number; complete: boolean; trials: Trial[] }[];
};

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const inputClass =
  "w-full rounded-none border border-[#0f1923]/25 bg-white px-3 py-2 text-sm font-semibold text-[#0f1923] placeholder:text-[#5a6470]/60 focus:border-[#ff4655] focus:outline-none";

export default function ExperimentsView() {
  const [data, setData] = useState<ExperimentsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [condition, setCondition] = useState("");
  const [plannedDuration, setPlannedDuration] = useState("30");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const res = await fetch("/api/experiments", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as ExperimentsResponse;
      setData(json);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load experiments");
    }
  }

  useEffect(() => {
    let mounted = true;
    (async () => { if (mounted) await load(); })();
    const id = window.setInterval(load, 30000);
    return () => { mounted = false; window.clearInterval(id); };
  }, []);

  const activeTrial = data?.conditions.flatMap((c) => c.trials).find((t) => t.ended_at === null) ?? null;

  async function startTrial() {
    setBusy(true);
    try {
      const res = await fetch("/api/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          condition_code: condition,
          planned_door_duration_s: Number(plannedDuration) || undefined,
          notes: notes || undefined,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error ?? `HTTP ${res.status}`);
      setNotes("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "start failed");
    } finally {
      setBusy(false);
    }
  }

  async function endTrial() {
    if (!activeTrial) return;
    setBusy(true);
    try {
      const res = await fetch("/api/experiments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: activeTrial.id }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "end failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4">
      <div className="rounded-none border border-[#0f1923]/15 bg-white p-5 shadow-[0_1px_3px_rgba(15,25,35,0.08)]">
        <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#5a6470]">
          <span className="inline-block h-3 w-1 bg-[#ff4655]" aria-hidden="true" />
          Experiments
        </h2>
        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.1em] text-[#5a6470]">
          One condition = at least {data?.required_trials_per_condition ?? 5} repeated trials. See docs/EXPERIMENT_PROTOCOL.md for the trial checklist.
        </p>

        {error && <div className="mt-3 border-l-4 border-[#ff4655] bg-[#ffe1e4] p-3 text-sm font-semibold text-[#b3212e]">{error}</div>}

        {activeTrial ? (
          <div className="mt-4 border-l-4 border-[#0fae9e] bg-[#d8f5ef] p-4">
            <div className="text-sm font-black uppercase tracking-[0.1em] text-[#0a7d6f]">
              Running: {activeTrial.experiment_code} (started {new Date(activeTrial.started_at).toLocaleTimeString()})
            </div>
            <div className="mt-1 text-xs font-semibold text-[#0a7d6f]">
              Planned door-open duration: {num(activeTrial.planned_door_duration_s) ?? "--"} s{activeTrial.notes ? ` · ${activeTrial.notes}` : ""}
            </div>
            <button onClick={endTrial} disabled={busy} className="mt-3 bg-[#0f1923] px-4 py-2 text-xs font-bold uppercase tracking-[0.15em] text-white hover:bg-[#1a2a3d] disabled:opacity-50 [clip-path:polygon(0_0,100%_0,100%_100%,8px_100%,0_calc(100%-8px))]">
              End trial
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input className={inputClass} placeholder="condition code (e.g. open30s)" value={condition} onChange={(e) => setCondition(e.target.value)} />
            <input className={inputClass} placeholder="planned open s" value={plannedDuration} onChange={(e) => setPlannedDuration(e.target.value)} inputMode="numeric" />
            <input className={inputClass} placeholder="notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button onClick={startTrial} disabled={busy || !condition} className="bg-[#ff4655] px-4 py-2 text-xs font-bold uppercase tracking-[0.15em] text-white hover:bg-[#e63a48] disabled:opacity-50 [clip-path:polygon(0_0,100%_0,100%_100%,8px_100%,0_calc(100%-8px))]">
              Start trial
            </button>
          </div>
        )}

        <div className="mt-4 space-y-4">
          {data?.conditions.map((c) => (
            <div key={c.condition_code}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black uppercase tracking-[0.1em] text-[#0f1923]">
                  {c.condition_code}
                  <span className={`ml-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] ${c.complete ? "bg-[#d8f5ef] text-[#0a7d6f]" : "bg-[#fdeeda] text-[#9a6b1f]"}`}>
                    {c.trial_count}/{data.required_trials_per_condition} trials {c.complete ? "· complete" : "· in progress"}
                  </span>
                </h3>
                <div className="flex gap-2 text-xs">
                  <a className="border border-[#0f1923]/25 px-3 py-1 font-bold uppercase tracking-[0.1em] text-[#0f1923] hover:bg-[#ece8e1]" href={`/api/experiments?condition_code=${encodeURIComponent(c.condition_code)}&format=csv&dataset=trials`}>
                    trials CSV
                  </a>
                  <a className="border border-[#0f1923]/25 px-3 py-1 font-bold uppercase tracking-[0.1em] text-[#0f1923] hover:bg-[#ece8e1]" href={`/api/experiments?condition_code=${encodeURIComponent(c.condition_code)}&format=csv&dataset=samples`}>
                    samples CSV
                  </a>
                </div>
              </div>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[10px] font-bold uppercase tracking-[0.15em] text-[#5a6470]">
                    <tr>
                      <th className="py-1 pr-3">trial</th>
                      <th className="py-1 pr-3">planned</th>
                      <th className="py-1 pr-3">actual</th>
                      <th className="py-1 pr-3">initial ΔT</th>
                      <th className="py-1 pr-3">D_T</th>
                      <th className="py-1 pr-3">recovery</th>
                      <th className="py-1 pr-3">notes</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono font-semibold text-[#0f1923]">
                    {c.trials.map((t) => {
                      const actual = num(t.actual_door_duration_s);
                      const initialDelta = num(t.initial_delta_t_c);
                      const dT = num(t.d_t_c_s);
                      const recovery = num(t.recovery_time_s);
                      return (
                        <tr key={t.id} className={t.anomaly ? "text-[#b3212e]" : ""}>
                          <td className="py-1 pr-3">{t.experiment_code}{t.ended_at === null ? " · running" : ""}</td>
                          <td className="py-1 pr-3">{num(t.planned_door_duration_s) ?? "--"} s</td>
                          <td className="py-1 pr-3">{actual === null ? "--" : `${actual.toFixed(1)} s`}</td>
                          <td className="py-1 pr-3">{initialDelta === null ? "--" : `${initialDelta.toFixed(2)} °C`}</td>
                          <td className="py-1 pr-3">{dT === null ? "--" : `${dT.toFixed(0)} °C·s`}</td>
                          <td className="py-1 pr-3">{recovery === null ? "--" : `${recovery.toFixed(0)} s`}</td>
                          <td className="py-1 pr-3 font-sans">{t.notes ?? ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
