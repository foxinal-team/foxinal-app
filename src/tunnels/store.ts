export type TunnelKind = "local" | "remote" | "dynamic";

export type SavedTunnel = {
  id: string;
  name: string;
  hostId: string;
  kind: TunnelKind;
  bindHost: string;
  bindPort: number;
  destHost: string;
  destPort: number;
};

export const TUNNELS_STORAGE_KEY = "foxinal-tunnels";

function isKind(value: unknown): value is TunnelKind {
  return value === "local" || value === "remote" || value === "dynamic";
}

export function normalizeSavedTunnel(raw: unknown): SavedTunnel | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== "string" || !item.id.trim()) return null;
  if (typeof item.hostId !== "string" || !item.hostId.trim()) return null;
  if (!isKind(item.kind)) return null;
  const bindPort = Number(item.bindPort);
  const destPort = Number(item.destPort);
  if (!Number.isInteger(bindPort) || bindPort < 1 || bindPort > 65535) return null;
  if (item.kind !== "dynamic") {
    if (!Number.isInteger(destPort) || destPort < 1 || destPort > 65535) return null;
  }
  return {
    id: item.id,
    name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : "Tunnel",
    hostId: item.hostId,
    kind: item.kind,
    bindHost:
      typeof item.bindHost === "string" && item.bindHost.trim()
        ? item.bindHost.trim()
        : "127.0.0.1",
    bindPort,
    destHost: typeof item.destHost === "string" ? item.destHost.trim() : "",
    destPort: Number.isInteger(destPort) ? destPort : 0,
  };
}

export function loadSavedTunnels(): SavedTunnel[] {
  try {
    const raw = localStorage.getItem(TUNNELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeSavedTunnel)
      .filter((item): item is SavedTunnel => item !== null);
  } catch {
    return [];
  }
}

export function saveSavedTunnels(tunnels: SavedTunnel[]) {
  localStorage.setItem(TUNNELS_STORAGE_KEY, JSON.stringify(tunnels));
}
