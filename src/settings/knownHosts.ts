import { invoke } from "@tauri-apps/api/core";
import type { InventoryItem } from "@/inventory/types";

export type KnownHostEntry = {
  id: string;
  hosts: string[];
  hashed: boolean;
  port: number | null;
  keyType: string;
  fingerprint: string;
};

export function listKnownHosts(): Promise<KnownHostEntry[]> {
  return invoke<KnownHostEntry[]>("list_ssh_known_hosts");
}

export function removeKnownHost(id: string): Promise<void> {
  return invoke<void>("remove_ssh_known_host", { id });
}

export function clearAllKnownHosts(): Promise<void> {
  return invoke<void>("clear_all_ssh_known_hosts");
}

/** Match inventory host names against known_hosts markers (address equality). */
export function inventoryLabelForKnownHost(
  entry: KnownHostEntry,
  items: InventoryItem[],
): string | null {
  if (entry.hashed || entry.hosts.length === 0) return null;
  const addresses = new Set(
    entry.hosts.map((h) => h.trim().toLowerCase()).filter(Boolean),
  );
  for (const item of items) {
    if (item.kind !== "host") continue;
    if (!addresses.has(item.address.trim().toLowerCase())) continue;
    if (entry.port != null && entry.port !== item.port) continue;
    return item.name;
  }
  return null;
}

export function filterKnownHosts(
  entries: KnownHostEntry[],
  query: string,
  labelFor: (entry: KnownHostEntry) => string | null = () => null,
): KnownHostEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((entry) => {
    const label = labelFor(entry)?.toLowerCase() ?? "";
    const hosts = entry.hosts.join(" ").toLowerCase();
    return (
      label.includes(q) ||
      hosts.includes(q) ||
      entry.keyType.toLowerCase().includes(q) ||
      entry.fingerprint.toLowerCase().includes(q) ||
      (entry.hashed && "hashed".includes(q))
    );
  });
}

export function hostDisplayLabel(entry: KnownHostEntry): string {
  if (entry.hashed) return "Hashed host";
  if (entry.hosts.length === 0) return "Unknown host";
  const primary = entry.hosts[0]!;
  if (entry.port != null && entry.port !== 22) {
    return `${primary}:${entry.port}`;
  }
  return entry.hosts.length > 1
    ? `${primary} (+${entry.hosts.length - 1})`
    : primary;
}
