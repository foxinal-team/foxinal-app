"use client";

import { IconShieldLock } from "@tabler/icons-react";
import { type FormEvent, useEffect, useState } from "react";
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
import { Label } from "@/components/ui/label";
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

  useEffect(() => {
    if (!open || !target) return;
    setSourceSudo(target.sourceIsRemote);
    setDestSudo(target.destIsRemote);
    setPassword(target.initialPassword ?? "");
  }, [open, target]);

  const isSingleAction = Boolean(target?.description);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSingleAction && !sourceSudo && !destSudo) return;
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

        <form className="flex flex-col gap-3.5" onSubmit={handleSubmit}>
          {target ? (
            <p className="m-0 rounded-sm border border-line bg-[var(--field-bg)] px-2.5 py-2 font-mono text-[0.74rem] text-ink-muted break-words [overflow-wrap:anywhere]">
              {target.errorMessage}
            </p>
          ) : null}

          {!isSingleAction ? (
            <div className="flex flex-col gap-2">
              <span className="text-[0.78rem] font-semibold text-foreground">
                Run with sudo on
              </span>
              {target?.sourceIsRemote ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <Checkbox
                    checked={sourceSudo}
                    onCheckedChange={(v) => setSourceSudo(Boolean(v))}
                  />
                  <span>Source ({target.sourceLabel})</span>
                </label>
              ) : null}
              {target?.destIsRemote ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <Checkbox
                    checked={destSudo}
                    onCheckedChange={(v) => setDestSudo(Boolean(v))}
                  />
                  <span>Destination ({target.destLabel})</span>
                </label>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sftp-sudo-password" className="text-[0.78rem] font-semibold">
              Sudo password
            </Label>
            <SecretInput
              id="sftp-sudo-password"
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              placeholder="Leave empty to use SSH password / NOPASSWD"
              autoComplete="current-password"
            />
            <p className="m-0 text-[0.72rem] text-ink-muted">
              Kept in memory for this session only; never written to disk.
            </p>
          </div>

          <DialogFooter className="mt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!isSingleAction && !sourceSudo && !destSudo}
            >
              {target?.confirmLabel ?? "Retry with sudo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
