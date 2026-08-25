export const ONLINE_TIMEOUT_MS = Number(process.env.DEVICE_ONLINE_TIMEOUT_MS ?? 60_000);
export const STALE_TIMEOUT_MS = Number(process.env.DEVICE_STALE_TIMEOUT_MS ?? 900_000);

export type HealthStatus = "ONLINE" | "STALE" | "OFFLINE" | "UNSEEN";

export type NodeHealth = {
  device_id: string;
  role: "INDOOR" | "OUTDOOR";
  label: string;
  status: HealthStatus;
  last_seen: string | null;
  seconds_since_seen: number | null;
  rssi_dbm: number | null;
  ntp_synced: boolean | null;
  clock_skew_s: number | null;
  clock_warning: string | null;
};

export function classifyHealth(
  secondsSinceSeen: number | null,
  onlineTimeoutS: number = ONLINE_TIMEOUT_MS / 1000,
  staleTimeoutS: number = STALE_TIMEOUT_MS / 1000,
): HealthStatus {
  if (secondsSinceSeen === null || !Number.isFinite(secondsSinceSeen)) return "UNSEEN";
  if (secondsSinceSeen <= onlineTimeoutS) return "ONLINE";
  if (secondsSinceSeen <= staleTimeoutS) return "STALE";
  return "OFFLINE";
}

export function clockQuality(
  capturedAt: Date | string | null,
  receivedAt: Date | string,
): { ntp_synced: boolean | null; clock_skew_s: number | null; clock_warning: string | null } {
  if (capturedAt === null) {
    return { ntp_synced: false, clock_skew_s: null, clock_warning: "NTP not synchronized: captured_at missing" };
  }
  const captured = typeof capturedAt === "string" ? new Date(capturedAt) : capturedAt;
  const received = typeof receivedAt === "string" ? new Date(receivedAt) : receivedAt;
  const skewS = (received.getTime() - captured.getTime()) / 1000;
  const warning =
    Math.abs(skewS) > 10
      ? `capture/receive skew ${skewS.toFixed(1)} s exceeds 10 s`
      : null;
  return { ntp_synced: true, clock_skew_s: Math.round(skewS * 10) / 10, clock_warning: warning };
}
