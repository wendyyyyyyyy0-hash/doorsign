export type DoorReading = {
  device_id: string;
  boot_id: string;
  seq: number;
  ts: string | Date;
  door_state: "OPEN" | "CLOSED";
};

export type DoorEvent = {
  source_device_id: string;
  boot_id: string;
  opened_at: string;
  closed_at: string | null;
  duration_s: number | null;
  start_unknown: boolean;
  end_truncated: boolean;
};

function toMs(ts: string | Date): number {
  return typeof ts === "string" ? new Date(ts).getTime() : ts.getTime();
}

function toIso(ts: string | Date): string {
  return (typeof ts === "string" ? new Date(ts) : ts).toISOString();
}

/**
 * Deterministic door-event extraction from level-based door readings.
 *
 * One event per observed OPEN -> CLOSED interval. door_state is a level signal
 * sampled every firmware interval; brief openings shorter than the sample
 * period may be invisible and are a documented limitation (see
 * docs/DATA_PROCESSING.md).
 *
 * Failure-mode flags:
 * - start_unknown: the OPEN interval was already in progress at the first
 *   reading of a boot (opening not observed); duration is a lower bound.
 * - end_truncated: the OPEN interval was interrupted by a reboot boundary
 *   while open; duration is a lower bound.
 * - closed_at null: the door was still open at the end of the data window
 *   (ongoing event).
 *
 * A reboot boundary always splits an open interval into two flagged events
 * rather than merging across unobserved time.
 */
export function extractDoorEvents(readings: DoorReading[]): DoorEvent[] {
  const deduped = new Map<string, DoorReading>();
  for (const r of readings) {
    const key = `${r.boot_id}:${r.seq}`;
    const existing = deduped.get(key);
    if (!existing || toMs(r.ts) < toMs(existing.ts)) deduped.set(key, r);
  }
  const ordered = [...deduped.values()].sort((a, b) => {
    const d = toMs(a.ts) - toMs(b.ts);
    return d !== 0 ? d : a.seq - b.seq;
  });

  const events: DoorEvent[] = [];
  let open: { openedAt: number; openedIso: string; bootId: string; startUnknown: boolean } | null = null;
  let prevBoot: string | null = null;
  let lastTs: number | null = null;

  const closeEvent = (closedAt: number, truncated: boolean) => {
    if (!open) return;
    events.push({
      source_device_id: ordered[0]?.device_id ?? "",
      boot_id: open.bootId,
      opened_at: open.openedIso,
      closed_at: new Date(closedAt).toISOString(),
      duration_s: Math.round((closedAt - open.openedAt) / 10) / 100,
      start_unknown: open.startUnknown,
      end_truncated: truncated,
    });
    open = null;
  };

  for (let i = 0; i < ordered.length; i++) {
    const r = ordered[i];
    const t = toMs(r.ts);
    const firstOfBoot = r.boot_id !== prevBoot;
    prevBoot = r.boot_id;

    if (firstOfBoot && open) {
      // Reboot boundary while the door was open: the closing moment was not
      // observed. Close at the last reading that still reported OPEN so the
      // recorded duration is a strict lower bound.
      closeEvent(lastTs ?? t, true);
    }
    lastTs = t;

    if (r.door_state === "OPEN") {
      if (!open) {
        open = { openedAt: t, openedIso: toIso(r.ts), bootId: r.boot_id, startUnknown: firstOfBoot };
      }
    } else if (r.door_state === "CLOSED") {
      if (open) closeEvent(t, false);
    }
  }

  if (open) {
    events.push({
      source_device_id: ordered[0]?.device_id ?? "",
      boot_id: open.bootId,
      opened_at: open.openedIso,
      closed_at: null,
      duration_s: null,
      start_unknown: open.startUnknown,
      end_truncated: false,
    });
  }

  return events;
}

export type TimedReading = { ts: string | Date } & Record<string, unknown>;

export type PairResult<T extends TimedReading> = {
  pairs: { indoor: T; outdoor: T; skew_s: number }[];
  indoor_unmatched: T[];
  outdoor_unmatched: T[];
  tolerance_s: number;
};

/**
 * Pair each indoor reading with the nearest-in-time outdoor reading within
 * `toleranceS`. Many indoor readings may map to the same outdoor reading;
 * this is intentional for Delta T series. Samples without a partner inside
 * the tolerance are retained in the unmatched lists instead of being dropped.
 * Skew is defined as t_indoor - t_outdoor in seconds.
 *
 * Both lists are sorted by timestamp before pairing; input order is irrelevant.
 */
export function pairReadings<T extends TimedReading>(
  indoor: T[],
  outdoor: T[],
  toleranceS: number = 10,
): PairResult<T> {
  const sortTs = (a: T, b: T) => toMs(a.ts) - toMs(b.ts);
  const inSorted = [...indoor].sort(sortTs);
  const outSorted = [...outdoor].sort(sortTs);

  const pairs: { indoor: T; outdoor: T; skew_s: number }[] = [];
  const usedOutdoor = new Set<number>();

  let cursor = 0;
  for (const inside of inSorted) {
    const t = toMs(inside.ts);
    while (cursor + 1 < outSorted.length && Math.abs(toMs(outSorted[cursor + 1].ts) - t) <= Math.abs(toMs(outSorted[cursor].ts) - t)) {
      cursor += 1;
    }
    if (cursor < outSorted.length) {
      const skewS = (t - toMs(outSorted[cursor].ts)) / 1000;
      if (Math.abs(skewS) <= toleranceS) {
        pairs.push({ indoor: inside, outdoor: outSorted[cursor], skew_s: Math.round(skewS * 100) / 100 });
        usedOutdoor.add(cursor);
      }
    }
  }

  return {
    pairs,
    indoor_unmatched: inSorted.filter((_, i) => !pairs.some((p) => p.indoor === inSorted[i])),
    outdoor_unmatched: outSorted.filter((_, j) => !usedOutdoor.has(j)),
    tolerance_s: toleranceS,
  };
}
