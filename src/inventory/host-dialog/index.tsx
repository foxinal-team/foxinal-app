import {
  IconCopy,
  IconKey,
  IconLock,
  IconServerSpark,
  IconUpload,
} from "@tabler/icons-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SecretInput,
  SecretTextarea,
} from "@/components/ui/secret-input";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  CLOUD_BADGE_META,
  OS_BADGE_META,
  type DetectedCloudBadge,
  type DetectedOsBadge,
  type HostCloudBadge,
  type HostOsBadge,
} from "@/inventory/badges";
import type { SaveResult } from "@/inventory/useInventory";
import {
  DEFAULT_SSH_PORT,
  defaultHostInput,
  type HostInput,
  type HostItem,
  hostInputFromItem,
} from "@/inventory/types";

type HostDialogProps = {
  open: boolean;
  mode: "create" | "edit" | "duplicate";
  parentLabel: string;
  initialHost?: HostItem | null;
  initialValues?: HostInput | null;
  onClose: () => void;
  onSubmit: (input: HostInput) => SaveResult | boolean;
};

function resolveResult(
  result: SaveResult | boolean,
  fallback: string,
): SaveResult {
  if (result === true) return { ok: true };
  if (result === false) return { ok: false, error: fallback };
  return result;
}

export function HostDialog({
  open,
  mode,
  parentLabel,
  initialHost = null,
  initialValues = null,
  onClose,
  onSubmit,
}: HostDialogProps) {
  const [form, setForm] = useState<HostInput>(defaultHostInput);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const labelRef = useRef<HTMLInputElement | null>(null);
  const addressRef = useRef<HTMLInputElement | null>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const portRef = useRef<HTMLInputElement | null>(null);
  const keyRef = useRef<HTMLTextAreaElement | null>(null);
  const keyFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialHost) {
      setForm(hostInputFromItem(initialHost));
    } else if (initialValues) {
      setForm(initialValues);
    } else {
      setForm(defaultHostInput());
    }
    setError("");
    setSubmitting(false);
    const id = window.setTimeout(() => labelRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, mode, initialHost, initialValues]);

  function updateField<K extends keyof HostInput>(key: K, value: HostInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!form.address.trim()) {
      setError("Enter a hostname or IP address.");
      toast.error("Enter a hostname or IP address.");
      addressRef.current?.focus();
      return;
    }
    if (!form.username.trim()) {
      setError("Enter a username.");
      toast.error("Enter a username.");
      usernameRef.current?.focus();
      return;
    }
    const port = Number(form.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      setError("Port must be between 1 and 65535.");
      toast.error("Port must be between 1 and 65535.");
      portRef.current?.focus();
      return;
    }
    if (form.authMethod === "key" && !form.privateKey.trim()) {
      setError("Paste a private key, or switch to password auth.");
      toast.error("Paste a private key, or switch to password auth.");
      keyRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const result = resolveResult(onSubmit(form), "Could not save host.");
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  const title =
    mode === "edit"
      ? "Edit host"
      : mode === "duplicate"
        ? "Duplicate host"
        : "New host";
  const lede =
    mode === "edit"
      ? `Update SSH details for “${initialHost?.name ?? ""}”`
      : mode === "duplicate"
        ? `Copy of credentials inside ${parentLabel}`
        : `SSH host inside ${parentLabel}`;
  const submitLabel =
    mode === "edit" ? "Save" : mode === "duplicate" ? "Duplicate" : "Create";

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !submitting) onClose();
      }}
    >
      <DialogContent size="wide" aria-busy={submitting || undefined}>
        <DialogHeader>
          <DialogIcon>
            {mode === "duplicate" ? (
              <IconCopy size={22} stroke={1.75} aria-hidden />
            ) : (
              <IconServerSpark size={22} stroke={1.75} aria-hidden />
            )}
          </DialogIcon>
          <div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{lede}</DialogDescription>
          </div>
        </DialogHeader>

        <form
          className="flex min-w-0 flex-col gap-3.5"
          onSubmit={handleSubmit}
          aria-busy={submitting || undefined}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="host-label" className="text-[0.78rem] font-semibold">
              Label
            </Label>
            <Input
              ref={labelRef}
              id="host-label"
              name="label"
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.currentTarget.value)}
              placeholder="e.g. prod-api"
              autoComplete="off"
              disabled={submitting}
            />
          </div>

          <div className="flex gap-2.5">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Label
                htmlFor="host-address"
                className="text-[0.78rem] font-semibold"
              >
                Address
              </Label>
              <Input
                ref={addressRef}
                id="host-address"
                name="address"
                type="text"
                value={form.address}
                onChange={(e) => updateField("address", e.currentTarget.value)}
                placeholder="e.g. 192.168.1.10"
                autoComplete="off"
                required
                disabled={submitting}
                aria-invalid={
                  error.toLowerCase().includes("hostname") ||
                  error.toLowerCase().includes("address")
                    ? true
                    : undefined
                }
              />
            </div>

            <div className="flex w-[5.5rem] shrink-0 flex-col gap-1.5">
              <Label htmlFor="host-port" className="text-[0.78rem] font-semibold">
                Port
              </Label>
              <Input
                ref={portRef}
                id="host-port"
                name="port"
                type="number"
                min={1}
                max={65535}
                value={form.port}
                disabled={submitting}
                aria-invalid={
                  error.toLowerCase().includes("port") ? true : undefined
                }
                onChange={(e) =>
                  updateField(
                    "port",
                    e.currentTarget.value === ""
                      ? DEFAULT_SSH_PORT
                      : Number(e.currentTarget.value),
                  )
                }
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="host-username"
              className="text-[0.78rem] font-semibold"
            >
              Username
            </Label>
            <Input
              ref={usernameRef}
              id="host-username"
              name="username"
              type="text"
              value={form.username}
              onChange={(e) => updateField("username", e.currentTarget.value)}
              placeholder="e.g. root"
              autoComplete="username"
              required
              disabled={submitting}
              aria-invalid={
                error.toLowerCase().includes("username") ? true : undefined
              }
            />
          </div>

          <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
            <legend className="mb-1.5 text-[0.78rem] font-semibold text-foreground">
              Credentials
            </legend>
            <div
              className="flex gap-1 rounded-sm border border-line bg-[var(--field-bg)] p-0.5"
              role="group"
              aria-label="Auth method"
            >
              <Button
                type="button"
                variant="ghost"
                className={cn(
                  "h-auto flex-1 gap-1.5 rounded-[calc(var(--radius-sm)-0.1rem)] border px-2.5 py-2 text-[0.78rem] font-semibold shadow-none",
                  form.authMethod === "password"
                    ? "border-fox/35 bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/15"
                    : "border-transparent text-ink-muted hover:text-ink"
                )}
                aria-pressed={form.authMethod === "password"}
                disabled={submitting}
                onClick={() => updateField("authMethod", "password")}
              >
                <IconLock size={16} stroke={1.75} aria-hidden />
                Password
              </Button>
              <Button
                type="button"
                variant="ghost"
                className={cn(
                  "h-auto flex-1 gap-1.5 rounded-[calc(var(--radius-sm)-0.1rem)] border px-2.5 py-2 text-[0.78rem] font-semibold shadow-none",
                  form.authMethod === "key"
                    ? "border-fox/35 bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/15"
                    : "border-transparent text-ink-muted hover:text-ink"
                )}
                aria-pressed={form.authMethod === "key"}
                disabled={submitting}
                onClick={() => updateField("authMethod", "key")}
              >
                <IconKey size={16} stroke={1.75} aria-hidden />
                SSH key
              </Button>
            </div>

            {form.authMethod === "password" ? (
              <div className="flex flex-col gap-1.5">
                <Label
                  htmlFor="host-password"
                  className="text-[0.78rem] font-semibold"
                >
                  Password
                </Label>
                <SecretInput
                  id="host-password"
                  name="password"
                  value={form.password}
                  onChange={(e) =>
                    updateField("password", e.currentTarget.value)
                  }
                  placeholder="Optional password"
                  autoComplete="new-password"
                  disabled={submitting}
                />
              </div>
            ) : (
              <div className="flex min-w-0 flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor="host-private-key"
                    className="text-[0.78rem] font-semibold"
                  >
                    Private key
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={submitting}
                    onClick={() => keyFileRef.current?.click()}
                  >
                    <IconUpload size={13} stroke={1.75} aria-hidden />
                    <span>Load key file…</span>
                  </Button>
                  <input
                    ref={keyFileRef}
                    type="file"
                    className="hidden"
                    accept=".pem,.key,.pub,text/plain"
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      if (!file) return;
                      void file.text().then((text) => {
                        updateField("privateKey", text);
                        e.currentTarget.value = "";
                      });
                    }}
                  />
                </div>
                <SecretTextarea
                  ref={keyRef}
                  id="host-private-key"
                  name="privateKey"
                  rows={5}
                  value={form.privateKey}
                  onChange={(e) =>
                    updateField("privateKey", e.currentTarget.value)
                  }
                  placeholder="Paste private key (PEM)"
                  disabled={submitting}
                  aria-invalid={
                    error.toLowerCase().includes("private key")
                      ? true
                      : undefined
                  }
                  className="min-h-24 resize-y rounded-[var(--radius-sm)] border-[var(--line)] bg-[var(--field-bg)] font-mono text-[0.8rem] leading-[1.45] placeholder:text-[var(--placeholder)] focus-visible:ring-[var(--ring)]"
                />
              </div>
            )}
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="host-os-badge" className="text-[0.78rem] font-semibold">
                OS / Distro
              </Label>
              <select
                id="host-os-badge"
                value={form.osBadge ?? "auto"}
                disabled={submitting}
                onChange={(e) =>
                  updateField("osBadge", e.currentTarget.value as HostOsBadge)
                }
                className="h-9 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--field-bg)] px-2.5 text-xs text-ink outline-none focus:border-fox/45 focus:ring-[3px] focus:ring-[var(--ring)]"
              >
                <option value="auto">
                  {form.detectedOs
                    ? `Auto (${OS_BADGE_META[form.detectedOs].shortLabel})`
                    : "Auto-detect"}
                </option>
                {(Object.keys(OS_BADGE_META) as DetectedOsBadge[]).map((key) => (
                  <option key={key} value={key}>
                    {OS_BADGE_META[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="host-cloud-badge" className="text-[0.78rem] font-semibold">
                Cloud / Provider
              </Label>
              <select
                id="host-cloud-badge"
                value={form.cloudBadge ?? "auto"}
                disabled={submitting}
                onChange={(e) =>
                  updateField(
                    "cloudBadge",
                    e.currentTarget.value as HostCloudBadge,
                  )
                }
                className="h-9 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--field-bg)] px-2.5 text-xs text-ink outline-none focus:border-fox/45 focus:ring-[3px] focus:ring-[var(--ring)]"
              >
                <option value="auto">
                  {form.detectedCloud
                    ? `Auto (${CLOUD_BADGE_META[form.detectedCloud].shortLabel})`
                    : "Auto-detect"}
                </option>
                <option value="none">None</option>
                {(Object.keys(CLOUD_BADGE_META) as DetectedCloudBadge[]).map(
                  (key) => (
                    <option key={key} value={key}>
                      {CLOUD_BADGE_META[key].label}
                    </option>
                  ),
                )}
              </select>
            </div>
          </div>

          <DialogFooter className="mt-1">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={onClose}
            >
              <span>Cancel</span>
            </Button>
            <Button type="submit" disabled={submitting} aria-busy={submitting || undefined}>
              <span>{submitting ? "Saving…" : submitLabel}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
