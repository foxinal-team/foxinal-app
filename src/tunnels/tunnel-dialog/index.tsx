import { IconArrowsExchange } from "@tabler/icons-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { DialogIcon } from "@/components/dialog-icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FORM_STACK_CLASS, fieldControlProps } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { HostItem } from "@/inventory/types";
import type { SavedTunnel, TunnelKind } from "@/tunnels/store";

const SELECT_TRIGGER_CLASS =
  "!h-10 w-full min-w-0 rounded-[var(--radius-sm)] border-line bg-[var(--field-bg)]";

type TunnelDialogProps = {
  open: boolean;
  tunnel?: SavedTunnel | null;
  hosts: HostItem[];
  onClose: () => void;
  onSubmit: (tunnel: SavedTunnel) => void;
};

type TunnelErrors = {
  name?: string;
  hostId?: string;
  bindHost?: string;
  bindPort?: string;
  destHost?: string;
  destPort?: string;
};

function emptyTunnel(hostId: string): SavedTunnel {
  return {
    id: crypto.randomUUID(),
    name: "Local forward",
    hostId,
    kind: "local",
    bindHost: "127.0.0.1",
    bindPort: 8080,
    destHost: "127.0.0.1",
    destPort: 80,
  };
}

function isPort(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 65535;
}

export function TunnelDialog({
  open,
  tunnel = null,
  hosts,
  onClose,
  onSubmit,
}: TunnelDialogProps) {
  const [form, setForm] = useState<SavedTunnel>(() =>
    emptyTunnel(hosts[0]?.id ?? ""),
  );
  const [errors, setErrors] = useState<TunnelErrors>({});
  const nameRef = useRef<HTMLInputElement | null>(null);
  const bindHostRef = useRef<HTMLInputElement | null>(null);
  const bindPortRef = useRef<HTMLInputElement | null>(null);
  const destHostRef = useRef<HTMLInputElement | null>(null);
  const destPortRef = useRef<HTMLInputElement | null>(null);
  const editing = Boolean(tunnel);
  const defaultHostId = hosts[0]?.id ?? "";
  const tunnelRef = useRef(tunnel);
  tunnelRef.current = tunnel;
  const tunnelId = tunnel?.id ?? null;

  useEffect(() => {
    if (!open) return;
    const current = tunnelRef.current;
    setForm(current ? { ...current } : emptyTunnel(defaultHostId));
    setErrors({});
    const id = window.setTimeout(() => nameRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, tunnelId, defaultHostId]);

  function updateField<K extends keyof SavedTunnel>(key: K, value: SavedTunnel[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const errorKey = key as keyof TunnelErrors;
      if (!prev[errorKey]) return prev;
      return { ...prev, [errorKey]: undefined };
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const next: TunnelErrors = {};
    if (!form.name.trim()) next.name = "Enter a tunnel name.";
    if (!form.hostId || !hosts.some((host) => host.id === form.hostId)) {
      next.hostId = "Pick a saved host for this tunnel.";
    }
    if (!form.bindHost.trim()) next.bindHost = "Enter a bind address.";
    if (!isPort(form.bindPort)) {
      next.bindPort = "Bind port must be between 1 and 65535.";
    }
    if (form.kind !== "dynamic") {
      if (!form.destHost.trim()) next.destHost = "Enter a destination address.";
      if (!isPort(form.destPort)) {
        next.destPort = "Destination port must be between 1 and 65535.";
      }
    }
    if (Object.values(next).some(Boolean)) {
      setErrors(next);
      if (next.name) nameRef.current?.focus();
      else if (next.bindHost) bindHostRef.current?.focus();
      else if (next.bindPort) bindPortRef.current?.focus();
      else if (next.destHost) destHostRef.current?.focus();
      else destPortRef.current?.focus();
      return;
    }
    onSubmit({
      ...form,
      name: form.name.trim(),
      bindHost: form.bindHost.trim(),
      destHost: form.destHost.trim(),
    });
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent size="wide">
        <DialogHeader>
          <DialogIcon>
            <IconArrowsExchange size={22} stroke={1.75} aria-hidden />
          </DialogIcon>
          <div>
            <DialogTitle>{editing ? "Edit tunnel" : "New tunnel"}</DialogTitle>
            <DialogDescription>
              {editing
                ? `Update forward details for “${tunnel?.name ?? ""}”`
                : "Local, remote, or SOCKS forward without opening a shell."}
            </DialogDescription>
          </div>
        </DialogHeader>
        <form className={FORM_STACK_CLASS} onSubmit={handleSubmit} noValidate>
          <Field label="Name" htmlFor="tunnel-name" error={errors.name}>
            <Input
              ref={nameRef}
              id="tunnel-name"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. prod postgres"
              autoComplete="off"
              {...fieldControlProps("tunnel-name", errors.name)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              label="Host"
              htmlFor="tunnel-host"
              error={errors.hostId}
              helpTitle="SSH host"
              help={
                <p>
                  Saved connection that carries the tunnel. Foxinal opens an SSH
                  session to this host and sets up the forward on that link.
                </p>
              }
            >
              <Select
                value={form.hostId}
                onValueChange={(hostId) => updateField("hostId", hostId)}
              >
                <SelectTrigger
                  id="tunnel-host"
                  className={SELECT_TRIGGER_CLASS}
                  {...fieldControlProps("tunnel-host", errors.hostId)}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {hosts.map((host) => (
                    <SelectItem key={host.id} value={host.id}>
                      {host.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label="Type"
              htmlFor="tunnel-kind"
              helpTitle="Tunnel type"
              help={
                <>
                  <p>
                    <strong>Local (-L)</strong> — apps on this Mac connect to
                    Bind:Port; Foxinal forwards that traffic through the SSH host
                    to Destination:Port.
                  </p>
                  <p>
                    <strong>Remote (-R)</strong> — apps on the remote side connect
                    to Bind:Port there; Foxinal forwards that traffic back to
                    Destination:Port on this Mac (or a host reachable from here).
                  </p>
                  <p>
                    <strong>Dynamic SOCKS (-D)</strong> — Bind:Port becomes a
                    SOCKS5 proxy on this Mac; destinations are chosen per
                    connection, so no Destination fields are needed.
                  </p>
                </>
              }
            >
              <Select
                value={form.kind}
                onValueChange={(kind) => updateField("kind", kind as TunnelKind)}
              >
                <SelectTrigger id="tunnel-kind" className={SELECT_TRIGGER_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="local">Local (-L)</SelectItem>
                  <SelectItem value="remote">Remote (-R)</SelectItem>
                  <SelectItem value="dynamic">Dynamic SOCKS (-D)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
            <Field
              label="Bind"
              htmlFor="tunnel-bind"
              error={errors.bindHost}
              helpTitle="Bind address"
              help={
                form.kind === "remote" ? (
                  <p>
                    Address on the <strong>SSH host</strong> where the tunnel
                    listens. Use <strong>127.0.0.1</strong> so only that host can
                    connect, or <strong>0.0.0.0</strong> if other machines on its
                    network should reach it (server sshd must allow it).
                  </p>
                ) : (
                  <p>
                    Address on <strong>this Mac</strong> where the tunnel listens.
                    Use <strong>127.0.0.1</strong> for local-only access, or{" "}
                    <strong>0.0.0.0</strong> to accept connections from other
                    devices on your network.
                  </p>
                )
              }
            >
              <Input
                ref={bindHostRef}
                id="tunnel-bind"
                value={form.bindHost}
                onChange={(e) => updateField("bindHost", e.target.value)}
                placeholder="127.0.0.1"
                autoComplete="off"
                spellCheck={false}
                {...fieldControlProps("tunnel-bind", errors.bindHost)}
              />
            </Field>
            <Field
              label="Port"
              htmlFor="tunnel-bind-port"
              error={errors.bindPort}
              helpTitle="Bind port"
              help={
                <p>
                  Port number that listens on the bind address. Pick a free port
                  (for example 8080 or 1080 for SOCKS).
                </p>
              }
            >
              <Input
                ref={bindPortRef}
                id="tunnel-bind-port"
                type="number"
                inputMode="numeric"
                min={1}
                max={65535}
                value={form.bindPort}
                onChange={(e) =>
                  updateField(
                    "bindPort",
                    e.target.value === "" ? 0 : Number(e.target.value),
                  )
                }
                {...fieldControlProps("tunnel-bind-port", errors.bindPort)}
              />
            </Field>
          </div>
          {form.kind !== "dynamic" ? (
            <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
              <Field
                label="Destination"
                htmlFor="tunnel-dest"
                error={errors.destHost}
                helpTitle="Destination"
                help={
                  form.kind === "remote" ? (
                    <p>
                      Where traffic ends up after it leaves the remote listener —
                      usually an address reachable from <strong>this Mac</strong>{" "}
                      (often <strong>127.0.0.1</strong> for a local service).
                    </p>
                  ) : (
                    <p>
                      Where traffic ends up after it leaves the SSH host —
                      usually an address reachable from that host (often{" "}
                      <strong>127.0.0.1</strong> for a service running there).
                    </p>
                  )
                }
              >
                <Input
                  ref={destHostRef}
                  id="tunnel-dest"
                  value={form.destHost}
                  onChange={(e) => updateField("destHost", e.target.value)}
                  placeholder="127.0.0.1"
                  autoComplete="off"
                  spellCheck={false}
                  {...fieldControlProps("tunnel-dest", errors.destHost)}
                />
              </Field>
              <Field
                label="Port"
                htmlFor="tunnel-dest-port"
                error={errors.destPort}
              >
                <Input
                  ref={destPortRef}
                  id="tunnel-dest-port"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={65535}
                  value={form.destPort}
                  onChange={(e) =>
                    updateField(
                      "destPort",
                      e.target.value === "" ? 0 : Number(e.target.value),
                    )
                  }
                  {...fieldControlProps("tunnel-dest-port", errors.destPort)}
                />
              </Field>
            </div>
          ) : null}
          <DialogFooter className="mt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              <span>Cancel</span>
            </Button>
            <Button type="submit">
              <span>{editing ? "Save" : "Create"}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
