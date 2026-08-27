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

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

type ExperimentsResponse = {
  ok: boolean;
  required_trials_per_condition: number;
  conditions: { condition_code: string; trial_count: number; complete: boolean; trials: Trial[] }[];
};

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100";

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
      <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">Experiments</h2>
        <p className="mt-1 text-xs text-zinc-500">
          One condition = at least {data?.required_trials_per_condition ?? 5} repeated trials. See docs/EXPERIMENT_PROTOCOL.md for the trial checklist.
        </p>

        {error && <div className="mt-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/20 dark:text-red-200">{error}</div>}

        {activeTrial ? (
          <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
            <div className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              Running: {activeTrial.experiment_code} (started {new Date(activeTrial.started_at).toLocaleTimeString()})
            </div>
            <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
              Planned door-open duration: {activeTrial.planned_door_duration_s ?? "--"} s{activeTrial.notes ? ` · ${activeTrial.notes}` : ""}
            </div>
            <button onClick={endTrial} disabled={busy} className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
              End trial
            </button>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <input className={inputClass} placeholder="condition code (e.g. open30s)" value={condition} onChange={(e) => setCondition(e.target.value)} />
            <input className={inputClass} placeholder="planned open s" value={plannedDuration} onChange={(e) => setPlannedDuration(e.target.value)} inputMode="numeric" />
            <input className={inputClass} placeholder="notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button onClick={startTrial} disabled={busy || !condition} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
              Start trial
            </button>
          </div>
        )}

        <div className="mt-4 space-y-4">
          {data?.conditions.map((c) => (
            <div key={c.condition_code}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">
                  {c.condition_code}
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${c.complete ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"}`}>
                    {c.trial_count}/{data.required_trials_per_condition} trials {c.complete ? "· complete" : "· in progress"}
                  </span>
                </h3>
                <div className="flex gap-2 text-xs">
                  <a className="rounded-full bg-zinc-100 px-3 py-1 font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300" href={`/api/experiments?condition_code=${encodeURIComponent(c.condition_code)}&format=csv&dataset=trials`}>
                    trials CSV
                  </a>
                  <a className="rounded-full bg-zinc-100 px-3 py-1 font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300" href={`/api/experiments?condition_code=${encodeURIComponent(c.condition_code)}&format=csv&dataset=samples`}>
                    samples CSV
                  </a>
                </div>
              </div>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-zinc-500">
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
                  <tbody className="font-mono text-zinc-700 dark:text-zinc-300">
                    {c.trials.map((t) => {
                      const actual = num(t.actual_door_duration_s);
                      const initialDelta = num(t.initial_delta_t_c);
                      const dT = num(t.d_t_c_s);
                      const recovery = num(t.recovery_time_s);
                      return (
                        <tr key={t.id} className={t.anomaly ? "text-amber-700 dark:text-amber-400" : ""}>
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
