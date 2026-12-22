import {
  IconCopy,
  IconServerSpark,
  IconUpload,
} from "@tabler/icons-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { AuthMethodToggle } from "@/components/auth-method-toggle";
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
  SecretInput,
  SecretTextarea,
} from "@/components/ui/secret-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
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
  defaultHostInput,
  type HostInput,
  type HostItem,
  type Identity,
  hostInputFromItem,
} from "@/inventory/types";

const NONE_VALUE = "none";
const SELECT_TRIGGER_CLASS =
  "!h-10 w-full min-w-0 rounded-[var(--radius-sm)] border-line bg-[var(--field-bg)]";

type HostErrors = {
  name?: string;
  address?: string;
  port?: string;
  username?: string;
  privateKey?: string;
  jumpHostId?: string;
};

type HostDialogProps = {
  open: boolean;
  mode: "create" | "edit" | "duplicate";
  parentLabel: string;
  initialHost?: HostItem | null;
  initialValues?: HostInput | null;
  identities?: Identity[];
  hosts?: HostItem[];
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
  identities = [],
  hosts = [],
  onClose,
  onSubmit,
}: HostDialogProps) {
  const [form, setForm] = useState<HostInput>(defaultHostInput);
  const [portText, setPortText] = useState(String(defaultHostInput().port));
  const [errors, setErrors] = useState<HostErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const labelRef = useRef<HTMLInputElement | null>(null);
  const addressRef = useRef<HTMLInputElement | null>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const portRef = useRef<HTMLInputElement | null>(null);
  const keyRef = useRef<HTMLTextAreaElement | null>(null);
  const keyFileRef = useRef<HTMLInputElement | null>(null);
  const initialHostRef = useRef(initialHost);
  const initialValuesRef = useRef(initialValues);
  initialHostRef.current = initialHost;
  initialValuesRef.current = initialValues;
  const initialHostId = initialHost?.id ?? null;

  useEffect(() => {
    if (!open) return;
    const host = initialHostRef.current;
    const values = initialValuesRef.current;
    const next =
      mode === "edit" && host
        ? hostInputFromItem(host)
        : values
          ? values
          : defaultHostInput();
    setForm(next);
    setPortText(String(next.port));
    setErrors({});
    setSubmitting(false);
    const id = window.setTimeout(() => labelRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, mode, initialHostId]);

  function updateField<K extends keyof HostInput>(key: K, value: HostInput[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      const errorKey = key as keyof HostErrors;
      if (!prev[errorKey]) return prev;
      return { ...prev, [errorKey]: undefined };
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const next: HostErrors = {};
    if (!form.address.trim()) next.address = "Enter a hostname or IP address.";
    if (!form.username.trim() && !form.identityId) next.username = "Enter a username.";
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      next.port = "Port must be between 1 and 65535.";
    }
    if (!form.identityId && form.authMethod === "key" && !form.privateKey.trim()) {
      next.privateKey = "Paste a private key, or switch to password auth.";
    }
    if (next.address || next.username || next.port || next.privateKey) {
      setErrors(next);
      if (next.address) addressRef.current?.focus();
      else if (next.port) portRef.current?.focus();
      else if (next.username) usernameRef.current?.focus();
      else keyRef.current?.focus();
      return;
    }

    const payload = { ...form, port };
    setSubmitting(true);
    setErrors({});
    try {
      const result = resolveResult(onSubmit(payload), "Could not save host.");
      if (!result.ok) {
        const lower = result.error.toLowerCase();
        if (lower.includes("name")) {
          setErrors({ name: result.error });
          labelRef.current?.focus();
        } else if (lower.includes("address")) {
          setErrors({ address: result.error });
          addressRef.current?.focus();
        } else if (lower.includes("username")) {
          setErrors({ username: result.error });
          usernameRef.current?.focus();
        } else if (lower.includes("port")) {
          setErrors({ port: result.error });
          portRef.current?.focus();
        } else if (lower.includes("jump")) {
          setErrors({ jumpHostId: result.error });
        } else {
          toast.error(result.error);
        }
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
          className={FORM_STACK_CLASS}
          onSubmit={handleSubmit}
          noValidate
          aria-busy={submitting || undefined}
        >
          <Field
            label="Label"
            htmlFor="host-label"
            error={errors.name}
            hint="Optional. Falls back to the address."
          >
            <Input
              ref={labelRef}
              id="host-label"
              name="label"
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="e.g. prod-api"
              autoComplete="off"
              disabled={submitting}
              {...fieldControlProps("host-label", errors.name)}
            />
          </Field>

          <div className="flex gap-3">
            <Field
              className="min-w-0 flex-1"
              label="Address"
              htmlFor="host-address"
              error={errors.address}
            >
              <Input
                ref={addressRef}
                id="host-address"
                name="address"
                type="text"
                value={form.address}
                onChange={(e) => updateField("address", e.target.value)}
                placeholder="192.168.1.10 or host.example.com"
                autoComplete="off"
                spellCheck={false}
                disabled={submitting}
                {...fieldControlProps("host-address", errors.address)}
              />
            </Field>

            <Field
              className="w-[5.5rem] shrink-0"
              label="Port"
              htmlFor="host-port"
              error={errors.port}
            >
              <Input
                ref={portRef}
                id="host-port"
                name="port"
                type="number"
                inputMode="numeric"
                min={1}
                max={65535}
                value={portText}
                disabled={submitting}
                {...fieldControlProps("host-port", errors.port)}
                onChange={(e) => {
                  const value = e.target.value;
                  setPortText(value);
                  const parsed = Number(value);
                  if (Number.isInteger(parsed)) updateField("port", parsed);
                  setErrors((prev) =>
                    prev.port ? { ...prev, port: undefined } : prev,
                  );
                }}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field
              label="Identity"
              htmlFor="host-identity"
              helpTitle="Identity"
              help={
                <p>
                  Reuse a username and password or key from the{" "}
                  <strong>Keys</strong> page. Choose{" "}
                  <strong>Host credentials</strong> to store login details only
                  on this host.
                </p>
              }
            >
              <Select
                value={form.identityId ?? NONE_VALUE}
                disabled={submitting}
                onValueChange={(value) => {
                  const identityId = value === NONE_VALUE ? null : value;
                  const identity = identities.find((item) => item.id === identityId);
                  setForm((prev) => ({
                    ...prev,
                    identityId,
                    ...(identity
                      ? {
                          username: identity.username,
                          authMethod: identity.authMethod,
                          password: identity.password,
                          privateKey: identity.privateKey,
                        }
                      : {}),
                  }));
                  setErrors((prev) => ({
                    ...prev,
                    username: undefined,
                    privateKey: undefined,
                  }));
                }}
              >
                <SelectTrigger id="host-identity" className={SELECT_TRIGGER_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>Host credentials</SelectItem>
                  {identities.map((identity) => (
                    <SelectItem key={identity.id} value={identity.id}>
                      {identity.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              label="Jump host"
              htmlFor="host-jump"
              error={errors.jumpHostId}
              helpTitle="Jump host"
              help={
                <p>
                  Connect through another saved host first (OpenSSH{" "}
                  <strong>ProxyJump</strong>). Use this when the target is only
                  reachable from a bastion or jump box.
                </p>
              }
            >
              <Select
                value={form.jumpHostId ?? NONE_VALUE}
                disabled={submitting}
                onValueChange={(value) =>
                  updateField("jumpHostId", value === NONE_VALUE ? null : value)
                }
              >
                <SelectTrigger id="host-jump" className={SELECT_TRIGGER_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>Direct connection</SelectItem>
                  {hosts
                    .filter((host) => host.id !== initialHost?.id)
                    .map((host) => (
                      <SelectItem key={host.id} value={host.id}>
                        {host.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field label="Username" htmlFor="host-username" error={errors.username}>
            <Input
              ref={usernameRef}
              id="host-username"
              name="username"
              type="text"
              value={form.username}
              onChange={(e) => updateField("username", e.target.value)}
              placeholder="e.g. root"
              autoComplete="username"
              disabled={submitting || Boolean(form.identityId)}
              {...fieldControlProps("host-username", errors.username)}
            />
          </Field>

          <fieldset
            className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
            disabled={Boolean(form.identityId) || submitting}
          >
            <legend className="mb-0 text-[0.8125rem] font-medium text-ink">
              Credentials
            </legend>
            <AuthMethodToggle
              value={form.authMethod}
              disabled={submitting || Boolean(form.identityId)}
              onChange={(authMethod) => updateField("authMethod", authMethod)}
            />

            {form.authMethod === "password" ? (
              <Field
                label="Password"
                htmlFor="host-password"
                hint="Optional. Leave blank to be prompted when connecting."
              >
                <SecretInput
                  id="host-password"
                  name="password"
                  value={form.password}
                  onChange={(e) =>
                    updateField("password", e.target.value)
                  }
                  autoComplete="new-password"
                  disabled={submitting || Boolean(form.identityId)}
                />
              </Field>
            ) : (
              <Field
                label="Private key"
                htmlFor="host-private-key"
                error={errors.privateKey}
                helpTitle="Private key"
                help={
                  <p>
                    Paste an OpenSSH private key (PEM / OpenSSH format), or load
                    a key file. The key stays in your local vault — Foxinal does
                    not upload it.
                  </p>
                }
                labelEnd={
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
                }
              >
                <input
                  ref={keyFileRef}
                  type="file"
                  className="hidden"
                  accept=".pem,.key,.pub,text/plain"
                  onChange={(e) => {
                    const input = e.currentTarget;
                    const file = input.files?.[0];
                    if (!file) return;
                    void file.text().then((text) => {
                      updateField("privateKey", text);
                      input.value = "";
                    });
                  }}
                />
                <SecretTextarea
                  ref={keyRef}
                  id="host-private-key"
                  name="privateKey"
                  rows={5}
                  value={form.privateKey}
                  onChange={(e) =>
                    updateField("privateKey", e.target.value)
                  }
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  disabled={submitting || Boolean(form.identityId)}
                  {...fieldControlProps("host-private-key", errors.privateKey)}
                  className="min-h-24 resize-y rounded-[var(--radius-sm)] border-[var(--line)] bg-[var(--field-bg)] font-mono text-[0.8rem] leading-[1.45] placeholder:text-[var(--placeholder)] focus-visible:ring-[var(--ring)]"
                />
              </Field>
            )}
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="OS / Distro" htmlFor="host-os-badge">
              <Select
                value={form.osBadge ?? "auto"}
                disabled={submitting}
                onValueChange={(value) =>
                  updateField("osBadge", value as HostOsBadge)
                }
              >
                <SelectTrigger id="host-os-badge" className={SELECT_TRIGGER_CLASS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">
                    {form.detectedOs
                      ? `Auto (${OS_BADGE_META[form.detectedOs].shortLabel})`
                      : "Auto-detect"}
                  </SelectItem>
                  {(Object.keys(OS_BADGE_META) as DetectedOsBadge[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {OS_BADGE_META[key].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <Field label="Cloud / Provider" htmlFor="host-cloud-badge">
              <Select
                value={form.cloudBadge ?? "auto"}
                disabled={submitting}
                onValueChange={(value) =>
                  updateField("cloudBadge", value as HostCloudBadge)
                }
              >
                <SelectTrigger
                  id="host-cloud-badge"
                  className={SELECT_TRIGGER_CLASS}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">
                    {form.detectedCloud
                      ? `Auto (${CLOUD_BADGE_META[form.detectedCloud].shortLabel})`
                      : "Auto-detect"}
                  </SelectItem>
                  <SelectItem value="none">None</SelectItem>
                  {(Object.keys(CLOUD_BADGE_META) as DetectedCloudBadge[]).map(
                    (key) => (
                      <SelectItem key={key} value={key}>
                        {CLOUD_BADGE_META[key].label}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </Field>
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
