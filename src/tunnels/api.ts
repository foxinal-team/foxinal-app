import { invoke } from "@tauri-apps/api/core";
import type { HostItem } from "@/inventory/types";
import { jumpInvokeFields } from "@/inventory/connect";
import type { SavedTunnel } from "./store";

export type TunnelStatus = {
  id: string;
  kind: string;
  bindHost: string;
  bindPort: number;
  destHost: string;
  destPort: number;
  running: boolean;
  error: string | null;
};

export async function startSshTunnel(
  tunnel: SavedTunnel,
  host: HostItem,
  jump?: HostItem | null,
): Promise<TunnelStatus> {
  return invoke<TunnelStatus>("start_ssh_tunnel", {
    id: tunnel.id,
    kind: tunnel.kind,
    address: host.address,
    port: host.port,
    username: host.username,
    authMethod: host.authMethod,
    password: host.password,
    privateKey: host.privateKey,
    bindHost: tunnel.bindHost,
    bindPort: tunnel.bindPort,
    destHost: tunnel.destHost,
    destPort: tunnel.destPort,
    ...jumpInvokeFields(jump ?? null),
  });
}

export async function stopSshTunnel(id: string): Promise<void> {
  await invoke("stop_ssh_tunnel", { id });
}

export async function listSshTunnels(): Promise<TunnelStatus[]> {
  return invoke<TunnelStatus[]>("list_ssh_tunnels");
}
