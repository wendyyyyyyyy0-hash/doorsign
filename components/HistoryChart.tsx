"use client";

import { useEffect, useMemo, useState } from "react";

export type Series = {
  name: string;
  color: string;
  points: { t: number; v: number }[];
};

export type EventBand = {
  openedAt: number;
  closedAt: number | null;
  startUnknown: boolean;
  endTruncated: boolean;
};

type Props = {
  series: Series[];
  events: EventBand[];
  yLabel: string;
  height?: number;
  bucketNote?: string;
};

const PADDING = { top: 16, right: 16, bottom: 36, left: 56 };
const VIEW_W = 960;
const GRID = "#d8d4cd";
const LABEL = "#5a6470";
const BAND = "rgba(255, 70, 85, 0.15)";

export default function HistoryChart({ series, events, yLabel, height = 320, bucketNote }: Props) {
  const [hover, setHover] = useState<{ x: number; items: { name: string; v: number }[]; t: number } | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  // Track viewport width to adapt tick density for phone/tablet/desktop/TV.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const update = () => setIsCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const viewH = isCompact ? Math.round(height * 0.85) : height;

  const { xMin, xMax, yMin, yMax } = useMemo(() => {
    const all = series.flatMap((s) => s.points);
    const xs = all.map((p) => p.t);
    const vs = all.map((p) => p.v);
    const evXs = events.flatMap((e) => [e.openedAt, e.closedAt ?? e.openedAt]);
    const xMin = Math.min(...xs, ...evXs);
    const xMax = Math.max(...xs, ...evXs, xMin + 1);
    let yMin = Math.min(...vs);
    let yMax = Math.max(...vs);
    if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) { yMin = 0; yMax = 1; }
    if (yMax - yMin < 0.5) { yMin -= 0.25; yMax += 0.25; }
    const pad = (yMax - yMin) * 0.08;
    return { xMin, xMax, yMin: yMin - pad, yMax: yMax + pad };
  }, [series, events]);

  const innerW = VIEW_W - PADDING.left - PADDING.right;
  const innerH = viewH - PADDING.top - PADDING.bottom;
  const toX = (t: number) => PADDING.left + ((t - xMin) / (xMax - xMin)) * innerW;
  const toY = (v: number) => PADDING.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;

  // Per-pixel-column min/max bucketing: preserves amplitude of short events.
  const bucketed = useMemo(() => {
    return series.map((s) => {
      if (s.points.length <= innerW) return { ...s, buckets: s.points.map((p) => ({ min: p.v, max: p.v, t: p.t })) };
      const buckets: { min: number; max: number; t: number }[] = [];
      for (const p of s.points) {
        const idx = Math.min(innerW - 1, Math.max(0, Math.floor(((p.t - xMin) / (xMax - xMin)) * innerW)));
        if (!buckets[idx]) buckets[idx] = { min: p.v, max: p.v, t: p.t };
        else {
          buckets[idx].min = Math.min(buckets[idx].min, p.v);
          buckets[idx].max = Math.max(buckets[idx].max, p.v);
        }
      }
      return { ...s, buckets: buckets.filter(Boolean) };
    });
  }, [series, xMin, xMax, innerW]);

  const yTicks = useMemo(() => {
    const steps = isCompact ? 3 : 5;
    const ticks: number[] = [];
    for (let i = 0; i <= steps; i++) ticks.push(yMin + ((yMax - yMin) * i) / steps);
    return ticks;
  }, [yMin, yMax, isCompact]);

  const xTicks = useMemo(() => {
    const steps = isCompact ? 3 : 6;
    const ticks: { t: number; label: string }[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = xMin + ((xMax - xMin) * i) / steps;
      ticks.push({ t, label: new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
    }
    return ticks;
  }, [xMin, xMax, isCompact]);

  const onMove = (e: React.MouseEvent<SVGSVGElement> | React.TouchEvent<SVGSVGElement>) => {
    const isTouch = "touches" in e;
    const clientX = isTouch ? (e as React.TouchEvent<SVGSVGElement>).touches[0]?.clientX : (e as React.MouseEvent<SVGSVGElement>).clientX;
    if (clientX === undefined) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * VIEW_W;
    const t = xMin + ((px - PADDING.left) / innerW) * (xMax - xMin);
    const items = series
      .map((s) => {
        let best: { t: number; v: number } | null = null;
        for (const p of s.points) {
          if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
        }
        return best ? { name: s.name, v: best.v } : null;
      })
      .filter(Boolean) as { name: string; v: number }[];
    if (items.length) setHover({ x: px, items, t });
    else setHover(null);
  };

  if (series.every((s) => s.points.length === 0)) {
    return (
      <div className="flex h-40 items-center justify-center border border-dashed border-[#0f1923]/25 text-sm font-semibold uppercase tracking-[0.15em] text-[#5a6470]">
        No samples in this range.
      </div>
    );
  }

  return (
    <div>
      <svg
        viewBox={`0 0 ${VIEW_W} ${viewH}`}
        className="w-full touch-none"
        role="img"
        aria-label={`Chart: ${series.map((s) => s.name).join(", ")} over time`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        onTouchStart={onMove}
        onTouchMove={onMove}
        onTouchEnd={() => setHover(null)}
      >
        {/* door-open bands */}
        {events.map((e, i) => {
          const x1 = toX(e.openedAt);
          const x2 = toX(e.closedAt ?? xMax);
          return (
            <rect key={i} x={x1} y={PADDING.top} width={Math.max(1, x2 - x1)} height={innerH} fill={BAND} data-open-band={i} />
          );
        })}

        {yTicks.map((v, i) => (
          <g key={i}>
            <line x1={PADDING.left} x2={VIEW_W - PADDING.right} y1={toY(v)} y2={toY(v)} stroke={GRID} strokeWidth={1} />
            <text x={PADDING.left - 8} y={toY(v) + 4} textAnchor="end" fill={LABEL} fontSize={11} fontWeight={600}>{v.toFixed(1)}</text>
          </g>
        ))}
        {xTicks.map((tk, i) => (
          <text key={i} x={toX(tk.t)} y={viewH - 12} textAnchor="middle" fill={LABEL} fontSize={11} fontWeight={600}>{tk.label}</text>
        ))}
        <text x={12} y={PADDING.top + 4} fill={LABEL} fontSize={11} fontWeight={700}>{yLabel}</text>

        {bucketed.map((s) => {
          if (s.buckets.length === 0) return null;
          const d = s.buckets
            .map((b, i) => {
              const x = toX(b.t);
              const yMinPx = toY(b.max);
              const yMaxPx = toY(b.min);
              return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${yMinPx.toFixed(1)}${yMaxPx !== yMinPx ? ` L${x.toFixed(1)},${yMaxPx.toFixed(1)}` : ""}`;
            })
            .join(" ");
          return <path key={s.name} d={d} fill="none" stroke={s.color} strokeWidth={1.5} strokeLinejoin="round" />;
        })}

        {hover && (
          <line x1={hover.x} x2={hover.x} y1={PADDING.top} y2={PADDING.top + innerH} stroke="#ff4655" strokeWidth={1} strokeDasharray="4 3" />
        )}
      </svg>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-semibold uppercase tracking-[0.1em] text-[#5a6470] sm:text-[11px]">
        {series.map((s) => (
          <span key={s.name} className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-4" style={{ background: "rgba(255, 70, 85, 0.3)" }} />
          door open
        </span>
        {hover && (
          <div className="order-first w-full font-mono tracking-normal normal-case sm:order-none sm:w-auto">
            <span className="rounded-none bg-[#0f1923] px-2 py-1 text-[#0f1923] [background:#ece8e1]">
              {new Date(hover.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              {" · "}
              {hover.items.map((it) => `${it.name} ${it.v.toFixed(2)}`).join(" · ")}
            </span>
          </div>
        )}
      </div>
      {bucketNote && <p className="mt-1 text-xs font-semibold text-[#5a6470]">{bucketNote}</p>}
    </div>
  );
}
