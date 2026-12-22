"use client";

import { IconShieldLock } from "@tabler/icons-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { DialogIcon } from "@/components/dialog-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup } from "@/components/ui/field";
import { SecretInput } from "@/components/ui/secret-input";

export type SudoPromptTarget = {
  entryName: string;
  sourceLabel: string;
  destLabel: string;
  sourceIsRemote: boolean;
  destIsRemote: boolean;
  errorMessage: string;
  initialPassword?: string;
  /** Optional custom description for single-host SFTP operations (create, rename, delete, save). */
  description?: string;
  confirmLabel?: string;
};

type SudoTransferDialogProps = {
  open: boolean;
  target: SudoPromptTarget | null;
  onClose: () => void;
  onRetry: (opts: {
    sourceSudo: boolean;
    destSudo: boolean;
    password: string;
  }) => void;
};

export function SudoTransferDialog({
  open,
  target,
  onClose,
  onRetry,
}: SudoTransferDialogProps) {
  const [sourceSudo, setSourceSudo] = useState(false);
  const [destSudo, setDestSudo] = useState(false);
  const [password, setPassword] = useState("");
  const [targetError, setTargetError] = useState("");

  const targetRef = useRef(target);
  targetRef.current = target;
  const targetKey = target
    ? `${target.entryName}|${target.sourceLabel}|${target.destLabel}|${target.description ?? ""}`
    : "";

  useEffect(() => {
    if (!open || !targetRef.current) return;
    const current = targetRef.current;
    setSourceSudo(current.sourceIsRemote);
    setDestSudo(current.destIsRemote);
    setPassword(current.initialPassword ?? "");
    setTargetError("");
  }, [open, targetKey]);

  const isSingleAction = Boolean(target?.description);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSingleAction && !sourceSudo && !destSudo) {
      setTargetError("Select source or destination.");
      return;
    }
    onRetry({ sourceSudo, destSudo, password });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent size="wide">
        <DialogHeader>
          <DialogIcon>
            <IconShieldLock size={22} stroke={1.75} aria-hidden />
          </DialogIcon>
          <div className="min-w-0 flex-1">
            <DialogTitle>Elevate with sudo</DialogTitle>
            <DialogDescription>
              {target?.description
                ? target.description
                : target
                  ? `Permission denied transferring “${target.entryName}” (${target.sourceLabel} → ${target.destLabel}).`
                  : "Permission denied during transfer."}
            </DialogDescription>
          </div>
        </DialogHeader>

        <form className="flex min-w-0 flex-col gap-4" onSubmit={handleSubmit} noValidate>
          {target ? (
            <p className="m-0 rounded-sm border border-line bg-[var(--field-bg)] px-2.5 py-2 font-mono text-[0.74rem] text-ink-muted break-words [overflow-wrap:anywhere]">
              {target.errorMessage}
            </p>
          ) : null}

          {!isSingleAction ? (
            <FieldGroup
              legend="Run with sudo on"
              htmlFor="sftp-sudo-targets"
              error={targetError || undefined}
              helpTitle="Sudo targets"
              help={
                <p>
                  Choose which side of the transfer needs elevated permissions.
                  Foxinal runs the remote steps with <strong>sudo</strong> on
                  those hosts only.
                </p>
              }
            >
              {target?.sourceIsRemote ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <Checkbox
                    checked={sourceSudo}
                    onCheckedChange={(v) => {
                      setSourceSudo(Boolean(v));
                      if (targetError) setTargetError("");
                    }}
                  />
                  <span>Source ({target.sourceLabel})</span>
                </label>
              ) : null}
              {target?.destIsRemote ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <Checkbox
                    checked={destSudo}
                    onCheckedChange={(v) => {
                      setDestSudo(Boolean(v));
                      if (targetError) setTargetError("");
                    }}
                  />
                  <span>Destination ({target.destLabel})</span>
                </label>
              ) : null}
            </FieldGroup>
          ) : null}

          <Field
            label="Sudo password"
            htmlFor="sftp-sudo-password"
            hint="Optional if SSH is root or sudo is passwordless. Session memory only."
            helpTitle="Sudo password"
            help={
              <p>
                Password for <strong>sudo</strong> on the selected remote side.
                Leave empty if SSH already authenticates as root or the account
                has passwordless sudo. Kept in memory for this session only —
                never written to disk.
              </p>
            }
          >
            <SecretInput
              id="sftp-sudo-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </Field>

          <DialogFooter className="mt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">{target?.confirmLabel ?? "Retry with sudo"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
