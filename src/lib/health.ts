import { invoke } from "@tauri-apps/api/core";
import type { HostItem } from "@/inventory/types";
import { jumpInvokeFields } from "@/inventory/connect";

export type HostHealthSnapshot = {
  osLabel: string | null;
  cloudHint: string | null;
  load1m: number | null;
  load5m: number | null;
  load15m: number | null;
  cpuCores: number | null;
  memUsedBytes: number | null;
  memTotalBytes: number | null;
  diskUsedBytes: number | null;
  diskTotalBytes: number | null;
  uptimeSeconds: number | null;
};

export type HealthSeverity = "normal" | "warn" | "critical";

export function fetchHostHealthSnapshot(
  sessionId: string,
  host: HostItem,
  jump?: HostItem | null,
): Promise<HostHealthSnapshot> {
  return invoke<HostHealthSnapshot>("host_health_snapshot", {
    sessionId,
    address: host.address,
    port: host.port,
    username: host.username,
    authMethod: host.authMethod,
    password: host.password,
    privateKey: host.privateKey,
    ...jumpInvokeFields(jump ?? null),
  });
}

export function fetchLocalHealthSnapshot(): Promise<HostHealthSnapshot> {
  return invoke<HostHealthSnapshot>("local_health_snapshot");
}

export function disconnectHostHealth(sessionId: string): Promise<void> {
  return invoke<void>("host_health_disconnect", { sessionId });
}

export function calcUsagePercent(
  used: number | null,
  total: number | null,
): number | null {
  if (used === null || total === null || total <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((used / total) * 100)));
}

export function severityForPercent(pct: number | null): HealthSeverity {
  if (pct === null) return "normal";
  if (pct >= 92) return "critical";
  if (pct >= 80) return "warn";
  return "normal";
}

export function severityForLoad(
  load1m: number | null,
  cores: number | null,
): HealthSeverity {
  if (load1m === null) return "normal";
  const divisor = cores && cores > 0 ? cores : 1;
  const ratio = load1m / divisor;
  if (ratio >= 1.25) return "critical";
  if (ratio >= 0.85) return "warn";
  return "normal";
}

export function formatHealthBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return "—";
  const gib = 1024 ** 3;
  const mib = 1024 ** 2;
  if (bytes >= gib) {
    return `${(bytes / gib).toFixed(1)}G`;
  }
  return `${Math.round(bytes / mib)}M`;
}

export function formatUptimeShort(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}
