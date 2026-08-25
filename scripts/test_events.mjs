import { extractDoorEvents, pairReadings } from "../lib/events.ts";

let failures = 0;
function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

function R(minute, state, boot = "b1", seq = null) {
  const t = new Date(`2026-08-20T10:${String(minute).padStart(2, "0")}:00Z`);
  return { device_id: "indoor-a", boot_id: boot, seq: seq ?? minute, ts: t, door_state: state };
}

const S = (m) => `2026-08-20T10:${String(m).padStart(2, "0")}:00.000Z`;

// --- extractDoorEvents ---

// Normal: one event per OPEN->CLOSED interval
let ev = extractDoorEvents([R(0, "CLOSED"), R(1, "OPEN"), R(2, "OPEN"), R(3, "CLOSED"), R(4, "CLOSED")]);
check("normal interval -> exactly one event", ev.length === 1, JSON.stringify(ev));
check("normal opened_at = first OPEN reading", ev[0]?.opened_at === S(1));
check("normal closed_at = first CLOSED reading", ev[0]?.closed_at === S(3));
check("normal duration = 120 s", ev[0]?.duration_s === 120, String(ev[0]?.duration_s));
check("normal event carries no flags", !ev[0]?.start_unknown && !ev[0]?.end_truncated);

// Multiple events in sequence
ev = extractDoorEvents([R(0, "CLOSED"), R(1, "OPEN"), R(2, "CLOSED"), R(3, "OPEN"), R(4, "CLOSED")]);
check("two intervals -> two events", ev.length === 2, String(ev.length));
check("second event duration 60 s", ev[1]?.duration_s === 60, String(ev[1]?.duration_s));

// Data begins while door open
ev = extractDoorEvents([R(0, "OPEN"), R(1, "OPEN"), R(2, "CLOSED")]);
check("starts open -> start_unknown", ev.length === 1 && ev[0].start_unknown === true);
check("starts open -> duration is lower bound", ev[0]?.duration_s === 120, String(ev[0]?.duration_s));

// Data ends while door open (ongoing)
ev = extractDoorEvents([R(0, "CLOSED"), R(1, "OPEN"), R(2, "OPEN")]);
check("ends open -> ongoing event with null closed_at", ev.length === 1 && ev[0].closed_at === null && ev[0].duration_s === null);

// Reboot during open interval: split into truncated + unknown-start events
ev = extractDoorEvents([R(0, "CLOSED"), R(1, "OPEN"), R(2, "OPEN", "b1", 2), R(3, "OPEN", "b2", 0), R(4, "CLOSED", "b2", 1)]);
check("reboot during open -> two events", ev.length === 2, JSON.stringify(ev));
check("pre-reboot event end_truncated at last observed OPEN", ev[0]?.end_truncated === true && ev[0]?.closed_at === S(2));
check("pre-reboot duration is lower bound", ev[0]?.duration_s === 60, String(ev[0]?.duration_s));
check("post-reboot event start_unknown", ev[1]?.start_unknown === true && ev[1]?.boot_id === "b2");
check("post-reboot event closes normally", ev[1]?.opened_at === S(3) && ev[1]?.closed_at === S(4) && ev[1]?.duration_s === 60);

// Reboot where door closed before reboot: no split artifacts
ev = extractDoorEvents([R(0, "CLOSED"), R(1, "OPEN"), R(2, "CLOSED"), R(3, "CLOSED", "b2", 0)]);
check("reboot while closed -> one clean event", ev.length === 1 && !ev[0].end_truncated && ev[0].duration_s === 60);

// Duplicate (boot, seq) identities: deduped, earliest timestamp wins
ev = extractDoorEvents([R(1, "OPEN", "b1", 5), R(0, "CLOSED"), R(1, "OPEN"), R(2, "CLOSED"), R(2, "CLOSED", "b1", 2)]);
check("duplicate identities deduped", ev.length === 1 && ev[0].duration_s === 60, JSON.stringify(ev.length));

// Unordered input: deterministic by timestamp
ev = extractDoorEvents([R(2, "CLOSED"), R(0, "CLOSED"), R(1, "OPEN")]);
check("unordered input sorted deterministically", ev.length === 1 && ev[0].opened_at === S(1) && ev[0].closed_at === S(2));

// All closed: no events
ev = extractDoorEvents([R(0, "CLOSED"), R(1, "CLOSED")]);
check("no opens -> no events", ev.length === 0);

// --- pairReadings ---

const T = (m, s = 0) => `2026-08-20T10:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}Z`;

// Perfect 1:1 pairing
let pr = pairReadings(
  [{ ts: T(0), id: "i1" }, { ts: T(1), id: "i2" }],
  [{ ts: T(0), id: "o1" }, { ts: T(1), id: "o2" }],
  10,
);
check("1:1 pairs matched", pr.pairs.length === 2 && pr.pairs[0].indoor.id === "i1" && pr.pairs[0].outdoor.id === "o1");
check("pair skew zero for aligned timestamps", pr.pairs.every((p) => p.skew_s === 0));

// Nearest selection with skew, including reuse of an outdoor sample
pr = pairReadings(
  [{ ts: T(0, 0) }, { ts: T(0, 2) }],
  [{ ts: T(0, 1) }],
  10,
);
check("nearest outdoor reused for two indoor samples", pr.pairs.length === 2);
check("skew signs correct (+/-)", pr.pairs[0].skew_s === -1 && pr.pairs[1].skew_s === 1, `${pr.pairs[0].skew_s},${pr.pairs[1].skew_s}`);

// Tolerance rejection: outside samples retained unmatched
pr = pairReadings(
  [{ ts: T(0, 0) }],
  [{ ts: T(0, 12) }],
  10,
);
check("12 s gap beyond 10 s tolerance -> unmatched", pr.pairs.length === 0 && pr.indoor_unmatched.length === 1 && pr.outdoor_unmatched.length === 1);
check("tolerance echoed in result", pr.tolerance_s === 10);

// Tolerance boundary inclusive (skew is t_indoor - t_outdoor = -10 s here)
pr = pairReadings([{ ts: T(0, 0) }], [{ ts: T(0, 10) }], 10);
check("exactly 10 s skew is paired (inclusive)", pr.pairs.length === 1 && pr.pairs[0].skew_s === -10);

// One-sided emptiness
pr = pairReadings([{ ts: T(0) }], [], 10);
check("no outdoor data -> indoor retained unmatched", pr.pairs.length === 0 && pr.indoor_unmatched.length === 1);

// Unordered input pairing determinism
pr = pairReadings(
  [{ ts: T(1) }, { ts: T(0) }],
  [{ ts: T(1) }, { ts: T(0) }],
  5,
);
check("unordered pairing still matches by time", pr.pairs.length === 2 && pr.pairs.every((p) => p.skew_s === 0));

if (failures > 0) {
  console.log(`EVENT/PAIRING VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("Door-event extraction and pairing validation passed.");
