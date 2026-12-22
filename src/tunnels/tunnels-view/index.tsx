import { IconPlayerPlay, IconPlayerStop, IconPlus, IconTrash, IconArrowsExchange } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { resolveHostForConnect } from "@/inventory/connect";
import type { HostItem, Identity, InventoryItem } from "@/inventory/types";
import { toast } from "@/lib/toast";
import { listSshTunnels, startSshTunnel, stopSshTunnel } from "@/tunnels/api";
import {
  loadSavedTunnels,
  saveSavedTunnels,
  type SavedTunnel,
} from "@/tunnels/store";
import { TunnelDialog } from "@/tunnels/tunnel-dialog";

type TunnelsViewProps = {
  items: InventoryItem[];
  identities: Identity[];
  onBlockingDialogChange?: (open: boolean) => void;
};

export function TunnelsView({
  items,
  identities,
  onBlockingDialogChange,
}: TunnelsViewProps) {
  const hosts = useMemo(
    () => items.filter((item): item is HostItem => item.kind === "host"),
    [items],
  );
  const [tunnels, setTunnels] = useState<SavedTunnel[]>(() => loadSavedTunnels());
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<SavedTunnel | "new" | null>(null);

  useEffect(() => {
    void listSshTunnels()
      .then((list) => setRunning(new Set(list.map((item) => item.id))))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    onBlockingDialogChange?.(dialog !== null);
    return () => onBlockingDialogChange?.(false);
  }, [dialog, onBlockingDialogChange]);

  function persist(next: SavedTunnel[]) {
    setTunnels(next);
    saveSavedTunnels(next);
  }

  async function start(tunnel: SavedTunnel) {
    const host = hosts.find((item) => item.id === tunnel.hostId);
    if (!host) {
      toast.error("Pick a saved host for this tunnel.");
      return;
    }
    const resolved = resolveHostForConnect(host, items, identities);
    if (!resolved.ok) {
      toast.error(resolved.error);
      return;
    }
    try {
      await startSshTunnel(tunnel, resolved.value.host, resolved.value.jump);
      setRunning((prev) => new Set(prev).add(tunnel.id));
      toast.success(`Tunnel “${tunnel.name}” is running.`);
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Could not start tunnel.");
    }
  }

  async function stop(id: string) {
    try {
      await stopSshTunnel(id);
      setRunning((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    } catch {
      toast.error("Could not stop tunnel.");
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3 motion-safe:animate-panel-rise">
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-[var(--control-h)] shrink-0 place-items-center rounded-sm bg-fox/12 text-fox">
            <IconArrowsExchange size={20} stroke={1.75} />
          </span>
          <div>
            <h1 className="m-0 font-(family-name:--font-brand) text-[1.35rem] leading-tight font-bold tracking-[-0.03em] text-ink">
              Tunnels
            </h1>
            <p className="m-0 text-[0.82rem] text-ink-muted">
              Local, remote, and SOCKS forwards without opening a shell.
            </p>
          </div>
        </div>
        <Button
          type="button"
          disabled={hosts.length === 0}
          onClick={() => setDialog("new")}
        >
          <IconPlus size={16} stroke={1.75} aria-hidden />
          New tunnel
        </Button>
      </header>

      {tunnels.length === 0 ? (
        <div className="rounded-md border border-dashed border-line bg-surface/60 p-6 text-sm text-ink-muted">
          No saved tunnels yet.
        </div>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {tunnels.map((tunnel) => {
            const host = hosts.find((item) => item.id === tunnel.hostId);
            const live = running.has(tunnel.id);
            return (
              <li
                key={tunnel.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2.5"
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => setDialog(tunnel)}
                >
                  <p className="m-0 truncate text-sm font-semibold text-ink">
                    {tunnel.name}
                    {live ? " · running" : ""}
                  </p>
                  <p className="m-0 truncate text-xs text-ink-muted">
                    {tunnel.kind} · {host?.name ?? "Missing host"} · {tunnel.bindHost}:
                    {tunnel.bindPort}
                    {tunnel.kind !== "dynamic"
                      ? ` → ${tunnel.destHost}:${tunnel.destPort}`
                      : " SOCKS"}
                  </p>
                </button>
                <div className="flex gap-1.5">
                  {live ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => void stop(tunnel.id)}>
                      <IconPlayerStop size={15} stroke={1.75} aria-hidden />
                      Stop
                    </Button>
                  ) : (
                    <Button type="button" size="sm" onClick={() => void start(tunnel)}>
                      <IconPlayerPlay size={15} stroke={1.75} aria-hidden />
                      Start
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={() => setDialog(tunnel)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Delete ${tunnel.name}`}
                    onClick={() => {
                      if (live) void stop(tunnel.id);
                      persist(tunnels.filter((item) => item.id !== tunnel.id));
                    }}
                  >
                    <IconTrash size={16} stroke={1.75} aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <TunnelDialog
        open={dialog !== null}
        tunnel={dialog && dialog !== "new" ? dialog : null}
        hosts={hosts}
        onClose={() => setDialog(null)}
        onSubmit={(next) => {
          persist([...tunnels.filter((item) => item.id !== next.id), next]);
        }}
      />
    </section>
  );
}
