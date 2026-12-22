import { IconKey } from "@tabler/icons-react";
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
import { SecretInput, SecretTextarea } from "@/components/ui/secret-input";
import { toast } from "@/lib/toast";
import type { SaveResult } from "@/inventory/useInventory";
import {
  defaultIdentityInput,
  type Identity,
  type IdentityInput,
} from "@/inventory/types";

type IdentityDialogProps = {
  open: boolean;
  identity?: Identity | null;
  onClose: () => void;
  onSubmit: (input: IdentityInput) => SaveResult | boolean;
};

type IdentityErrors = {
  name?: string;
  username?: string;
  privateKey?: string;
};

export function IdentityDialog({
  open,
  identity = null,
  onClose,
  onSubmit,
}: IdentityDialogProps) {
  const [form, setForm] = useState<IdentityInput>(defaultIdentityInput);
  const [errors, setErrors] = useState<IdentityErrors>({});
  const nameRef = useRef<HTMLInputElement | null>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const keyRef = useRef<HTMLTextAreaElement | null>(null);
  const identityRef = useRef(identity);
  identityRef.current = identity;
  const identityId = identity?.id ?? null;

  useEffect(() => {
    if (!open) return;
    const current = identityRef.current;
    setForm(
      current
        ? {
            name: current.name,
            username: current.username,
            authMethod: current.authMethod,
            password: current.password,
            privateKey: current.privateKey,
          }
        : defaultIdentityInput(),
    );
    setErrors({});
    const id = window.setTimeout(() => nameRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, identityId]);

  function clearError(key: keyof IdentityErrors) {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const next: IdentityErrors = {};
    if (!form.name.trim()) next.name = "Enter a name.";
    if (!form.username.trim()) next.username = "Enter a username.";
    if (form.authMethod === "key" && !form.privateKey.trim()) {
      next.privateKey = "Paste a private key, or switch to password auth.";
    }
    if (next.name || next.username || next.privateKey) {
      setErrors(next);
      if (next.name) nameRef.current?.focus();
      else if (next.username) usernameRef.current?.focus();
      else keyRef.current?.focus();
      return;
    }
    const result = onSubmit(form);
    const ok = result === true || (typeof result === "object" && result.ok);
    if (!ok) {
      const message =
        typeof result === "object" && result && !result.ok
          ? result.error
          : "Could not save identity.";
      if (message.toLowerCase().includes("already exists")) {
        setErrors({ name: message });
        nameRef.current?.focus();
      } else {
        toast.error(message);
      }
      return;
    }
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogIcon>
            <IconKey size={22} stroke={1.75} aria-hidden />
          </DialogIcon>
          <div>
            <DialogTitle>{identity ? "Edit identity" : "New identity"}</DialogTitle>
            <DialogDescription>
              Reusable username and credentials for many hosts.
            </DialogDescription>
          </div>
        </DialogHeader>
        <form className={FORM_STACK_CLASS} onSubmit={handleSubmit} noValidate>
          <Field label="Name" htmlFor="identity-name" error={errors.name}>
            <Input
              ref={nameRef}
              id="identity-name"
              value={form.name}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, name: e.target.value }));
                clearError("name");
              }}
              placeholder="e.g. prod deploy"
              autoComplete="off"
              {...fieldControlProps("identity-name", errors.name)}
            />
          </Field>
          <Field label="Username" htmlFor="identity-username" error={errors.username}>
            <Input
              ref={usernameRef}
              id="identity-username"
              value={form.username}
              onChange={(e) => {
                setForm((prev) => ({ ...prev, username: e.target.value }));
                clearError("username");
              }}
              placeholder="e.g. deploy"
              autoComplete="username"
              {...fieldControlProps("identity-username", errors.username)}
            />
          </Field>
          <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
            <legend className="mb-0 text-[0.8125rem] font-medium text-ink">
              Authentication
            </legend>
            <AuthMethodToggle
              value={form.authMethod}
              disabled={false}
              onChange={(authMethod) => {
                setForm((prev) => ({ ...prev, authMethod }));
                if (authMethod === "password") clearError("privateKey");
              }}
            />
            {form.authMethod === "password" ? (
              <Field
                label="Password"
                htmlFor="identity-password"
                hint="Leave blank if you prefer to enter it when connecting."
              >
                <SecretInput
                  id="identity-password"
                  value={form.password}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, password: e.target.value }))
                  }
                  autoComplete="new-password"
                />
              </Field>
            ) : (
              <Field
                label="Private key"
                htmlFor="identity-key"
                error={errors.privateKey}
                helpTitle="Private key"
                help={
                  <p>
                    Paste an OpenSSH private key so hosts that use this identity
                    can authenticate without storing the key on each host. Kept
                    only in your local vault.
                  </p>
                }
              >
                <SecretTextarea
                  ref={keyRef}
                  id="identity-key"
                  rows={5}
                  value={form.privateKey}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, privateKey: e.target.value }));
                    clearError("privateKey");
                  }}
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  {...fieldControlProps("identity-key", errors.privateKey)}
                />
              </Field>
            )}
          </fieldset>
          <DialogFooter className="mt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">{identity ? "Save" : "Create"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
