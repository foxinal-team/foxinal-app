import {
  IconFile,
  IconFileImport,
  IconX,
} from "@tabler/icons-react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { useEffect, useState } from "react";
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
import { FieldGroup } from "@/components/ui/field";
import {
  basenameFromPath,
  isJsonPath,
} from "@/inventory/transfer";
import {
  defaultSshConfigPath,
  loadDefaultSshImportIo,
  previewSshConfigImport,
  type SshImportCandidate,
  type SshImportPreview,
} from "@/inventory/ssh-import";
import type { InventoryItem } from "@/inventory/types";
import { cn, isTauriRuntime } from "@/lib/utils";

type ImportDialogProps = {
  open: boolean;
  destinationLabel: string;
  items: InventoryItem[];
  busy?: boolean;
  onClose: () => void;
  onImportJson: (path: string) => void | Promise<void>;
  onImportSsh: (selected: SshImportCandidate[]) => void | Promise<void>;
};

type SelectedFile = {
  path: string;
  name: string;
};

type ImportSource = "json" | "ssh";

function keyLabel(candidate: SshImportCandidate): string {
  if (candidate.authMethod !== "key") return "Password / prompt";
  if (candidate.keyStatus === "loaded") return "Key loaded";
  if (candidate.keyStatus === "encrypted") return "Key needs passphrase";
  if (candidate.keyStatus === "missing") return "Key file missing";
  if (candidate.keyStatus === "invalid") return "Key file invalid";
  return "Key";
}

export function ImportDialog({
  open,
  destinationLabel,
  items,
  busy = false,
  onClose,
  onImportJson,
  onImportSsh,
}: ImportDialogProps) {
  const [source, setSource] = useState<ImportSource>("json");
  const [file, setFile] = useState<SelectedFile | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<SshImportPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [previewBusy, setPreviewBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSource("json");
    setFile(null);
    setError("");
    setDragging(false);
    setPreview(null);
    setSelectedIds([]);
    setPreviewBusy(false);
  }, [open]);

  async function loadSshPreview(path: string) {
    setPreviewBusy(true);
    setError("");
    try {
      const io = await loadDefaultSshImportIo();
      const next = await previewSshConfigImport(path, items, io);
      setPreview(next);
      setSelectedIds(
        next.candidates
          .filter((candidate) => !candidate.duplicate)
          .map((candidate) => candidate.id),
      );
      setFile({ path, name: basenameFromPath(path) });
    } catch (err) {
      setPreview(null);
      setSelectedIds([]);
      const message =
        typeof err === "string" && err.trim()
          ? err
          : err instanceof Error
            ? err.message
            : "Could not read that SSH config.";
      setError(message);
    } finally {
      setPreviewBusy(false);
    }
  }

  useEffect(() => {
    if (!open || !isTauriRuntime()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (cancelled || busy || previewBusy) return;
        const { type } = event.payload;
        if (type === "enter" || type === "over") {
          setDragging(true);
          return;
        }
        if (type === "leave") {
          setDragging(false);
          return;
        }
        if (type !== "drop") return;

        setDragging(false);
        const path = event.payload.paths[0];
        if (!path) return;
        if (source === "json") {
          if (!isJsonPath(path)) {
            setFile(null);
            setError("Drop a foxinal export JSON file (.json).");
            return;
          }
          setFile({ path, name: basenameFromPath(path) });
          setError("");
          return;
        }
        void loadSshPreview(path);
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [open, busy, previewBusy, source, items]);

  async function browseForFile() {
    if (busy || previewBusy) return;
    try {
      const selected = await openFileDialog({
        multiple: false,
        directory: false,
        title:
          source === "json"
            ? "Import foxinal connections"
            : "Import SSH config",
        filters:
          source === "json"
            ? [{ name: "JSON", extensions: ["json"] }]
            : undefined,
      });
      if (selected === null) return;
      const path = Array.isArray(selected) ? selected[0] : selected;
      if (!path) return;
      if (source === "json") {
        if (!isJsonPath(path)) {
          setFile(null);
          setError("Choose a foxinal export JSON file.");
          return;
        }
        setFile({ path, name: basenameFromPath(path) });
        setError("");
        return;
      }
      await loadSshPreview(path);
    } catch (err) {
      const message =
        typeof err === "string" && err.trim()
          ? err
          : err instanceof Error
            ? err.message
            : "Could not open the file picker.";
      setError(message);
    }
  }

  async function importDefaultSshConfig() {
    if (busy || previewBusy) return;
    try {
      const io = await loadDefaultSshImportIo();
      await loadSshPreview(defaultSshConfigPath(io.homeDir));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not resolve ~/.ssh/config.";
      setError(message);
    }
  }

  async function handleImport() {
    if (busy || previewBusy) return;
    setError("");
    if (source === "json") {
      if (!file) {
        setError("Choose a foxinal export JSON file.");
        return;
      }
      await onImportJson(file.path);
      return;
    }
    if (!preview) {
      setError("Choose an SSH config file.");
      return;
    }
    const selected = preview.candidates.filter(
      (candidate) =>
        selectedIds.includes(candidate.id) && !candidate.duplicate,
    );
    if (selected.length === 0) {
      setError("Select at least one host to import.");
      return;
    }
    await onImportSsh(selected);
  }

  const locked = busy || previewBusy;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !locked) onClose();
      }}
    >
      <DialogContent
        size={preview ? "settings" : "wide"}
        aria-busy={locked || undefined}
      >
        <DialogHeader>
          <DialogIcon>
            <IconFileImport size={22} stroke={1.75} aria-hidden />
          </DialogIcon>
          <div>
            <DialogTitle>Import connections</DialogTitle>
            <DialogDescription>
              Into {destinationLabel}. Import a Foxinal JSON export or an
              OpenSSH config.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-4">
          <div
            className="flex gap-1 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] p-0.5"
            role="group"
            aria-label="Import source"
          >
            <Button
              type="button"
              variant="ghost"
              disabled={locked}
              aria-pressed={source === "json"}
              className={cn(
                "h-auto flex-1 rounded-[calc(var(--radius-sm)-0.1rem)] border px-2.5 py-2 text-[0.8125rem] font-medium shadow-none",
                source === "json"
                  ? "border-fox/35 bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/15"
                  : "border-transparent text-ink-muted hover:text-ink",
              )}
              onClick={() => {
                setSource("json");
                setFile(null);
                setPreview(null);
                setError("");
              }}
            >
              Foxinal JSON
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={locked}
              aria-pressed={source === "ssh"}
              className={cn(
                "h-auto flex-1 rounded-[calc(var(--radius-sm)-0.1rem)] border px-2.5 py-2 text-[0.8125rem] font-medium shadow-none",
                source === "ssh"
                  ? "border-fox/35 bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/15"
                  : "border-transparent text-ink-muted hover:text-ink",
              )}
              onClick={() => {
                setSource("ssh");
                setFile(null);
                setPreview(null);
                setError("");
              }}
            >
              SSH config
            </Button>
          </div>

          {source === "ssh" && !preview ? (
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              onClick={() => void importDefaultSshConfig()}
            >
              Import ~/.ssh/config
            </Button>
          ) : null}

          {!preview ? (
            <FieldGroup
              htmlFor="import-file"
              error={!file ? error || undefined : undefined}
              legend={source === "json" ? "Foxinal export" : "SSH config"}
              helpTitle={source === "json" ? "Foxinal export" : "SSH config"}
              help={
                source === "json" ? (
                  <p>
                    Import a JSON file previously exported from Foxinal. Hosts
                    and groups land inside the current folder.
                  </p>
                ) : (
                  <p>
                    Parse an OpenSSH <strong>config</strong> file (including{" "}
                    <strong>~/.ssh/config</strong>). Foxinal previews Host
                    entries so you can pick which ones to add.
                  </p>
                )
              }
            >
              <button
                type="button"
                id="import-file"
                disabled={locked}
                onClick={() => void browseForFile()}
                aria-invalid={!file && error ? true : undefined}
                aria-describedby={!file && error ? "import-file-error" : undefined}
                className={cn(
                  "flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-dashed border-line bg-[var(--field-bg)] px-4 py-6 text-center transition-colors",
                  "hover:border-fox/45 hover:bg-fox/5",
                  "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-[var(--ring)] focus-visible:outline-none",
                  dragging && "border-fox bg-fox/10",
                  !file && error && "border-destructive",
                  locked && "pointer-events-none opacity-60",
                )}
              >
                <span className="grid size-10 place-items-center rounded-[var(--radius-sm)] bg-fox/12 text-fox">
                  <IconFileImport size={22} stroke={1.75} aria-hidden />
                </span>
                <span className="text-[0.9rem] font-semibold text-ink">
                  {dragging
                    ? "Drop to select"
                    : source === "json"
                      ? "Drag & drop a JSON file here"
                      : "Drag & drop an SSH config here"}
                </span>
                <span className="text-[0.8rem] text-ink-muted">
                  or click to browse
                </span>
              </button>
            </FieldGroup>
          ) : null}

          {file && !preview ? (
            <FieldGroup htmlFor="import-selected-file" error={file ? error || undefined : undefined}>
              <div
                id="import-selected-file"
                className="flex min-w-0 items-center gap-2 rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2"
              >
                <IconFile
                  className="shrink-0 text-fox"
                  size={18}
                  stroke={1.75}
                  aria-hidden
                />
                <span
                  className="min-w-0 flex-1 truncate text-[0.85rem] font-semibold text-ink"
                  title={file.path}
                >
                  {file.name}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-7 shrink-0"
                  disabled={locked}
                  aria-label="Remove selected file"
                  onClick={() => {
                    setFile(null);
                    setError("");
                  }}
                >
                  <IconX size={16} stroke={1.75} aria-hidden />
                </Button>
              </div>
            </FieldGroup>
          ) : null}

          {preview ? (
            <FieldGroup
              className="min-h-0 flex-1"
              htmlFor="import-hosts"
              error={error || undefined}
            >
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="m-0 truncate text-[0.8rem] text-ink-muted" title={preview.sourcePath}>
                  {preview.candidates.length} host
                  {preview.candidates.length === 1 ? "" : "s"} found
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={locked}
                  onClick={() => {
                    setPreview(null);
                    setFile(null);
                    setSelectedIds([]);
                  }}
                >
                  Choose another file
                </Button>
              </div>
              <div className="max-h-64 overflow-auto rounded-[var(--radius-sm)] border border-line">
                {preview.candidates.length === 0 ? (
                  <p className="m-0 px-3 py-6 text-center text-[0.8rem] text-ink-muted">
                    No importable Host entries found.
                  </p>
                ) : (
                  <ul className="m-0 divide-y divide-line p-0">
                    {preview.candidates.map((candidate) => {
                      const checked = selectedIds.includes(candidate.id);
                      return (
                        <li key={candidate.id} className="flex gap-2 px-3 py-2">
                          <Checkbox
                            checked={checked}
                            disabled={locked || candidate.duplicate}
                            aria-label={`Import ${candidate.name}`}
                            onCheckedChange={(value) => {
                              setSelectedIds((prev) =>
                                value === true
                                  ? [...prev, candidate.id]
                                  : prev.filter((id) => id !== candidate.id),
                              );
                              if (error) setError("");
                            }}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="m-0 truncate text-[0.85rem] font-semibold text-ink">
                              {candidate.name}
                            </p>
                            <p className="m-0 truncate text-[0.75rem] text-ink-muted">
                              {candidate.username}@{candidate.address}
                              {candidate.port === 22 ? "" : `:${candidate.port}`}
                              {" · "}
                              {keyLabel(candidate)}
                            </p>
                            {candidate.warnings.length > 0 ? (
                              <p className="m-0 text-[0.72rem] text-ink-muted">
                                {candidate.warnings.join(" · ")}
                              </p>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              {preview.warnings.length > 0 ? (
                <p className="m-0 text-[0.72rem] text-ink-muted">
                  {preview.warnings.join(" · ")}
                </p>
              ) : null}
            </div>
            </FieldGroup>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={locked}
            onClick={onClose}
          >
            <IconX size={16} stroke={1.75} aria-hidden />
            <span>Cancel</span>
          </Button>
          <Button
            type="button"
            disabled={locked}
            onClick={() => void handleImport()}
          >
            <IconFileImport size={16} stroke={1.75} aria-hidden />
            <span>
              {locked
                ? previewBusy
                  ? "Reading…"
                  : "Importing…"
                : "Import"}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
