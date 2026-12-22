import {
  IconCopy,
  IconRefresh,
  IconServer,
  IconTrash,
} from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDeleteDialog } from "@/inventory/confirm-delete-dialog";
import type { InventoryItem } from "@/inventory/types";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  clearAllKnownHosts,
  filterKnownHosts,
  hostDisplayLabel,
  inventoryLabelForKnownHost,
  listKnownHosts,
  removeKnownHost,
  type KnownHostEntry,
} from "@/settings/knownHosts";

type KnownHostsSectionProps = {
  active: boolean;
  inventoryItems: InventoryItem[];
};

type PendingAction =
  | { kind: "remove"; entry: KnownHostEntry }
  | { kind: "clear-all" }
  | null;

export function KnownHostsSection({
  active,
  inventoryItems,
}: KnownHostsSectionProps) {
  const [entries, setEntries] = useState<KnownHostEntry[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingAction>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const labelFor = useCallback(
    (entry: KnownHostEntry) =>
      inventoryLabelForKnownHost(entry, inventoryItems),
    [inventoryItems],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await listKnownHosts();
      setEntries(Array.isArray(next) ? next : []);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not load trusted hosts.";
      setLoadError(message);
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
  }, [active, refresh]);

  const filtered = filterKnownHosts(entries, query, labelFor);

  async function copyFingerprint(fp: string) {
    try {
      await navigator.clipboard.writeText(fp);
      toast.success("Fingerprint copied");
    } catch {
      toast.error("Could not copy fingerprint.");
    }
  }

  async function confirmPending() {
    if (!pending || busy) return;
    setBusy(true);
    try {
      if (pending.kind === "remove") {
        await removeKnownHost(pending.entry.id);
        toast.success("Trusted host removed");
      } else {
        await clearAllKnownHosts();
        toast.success("All trusted hosts cleared");
      }
      setPending(null);
      await refresh();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not update trusted hosts.";
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-line bg-field/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="m-0 text-[0.85rem] font-bold tracking-tight text-ink">
            Trusted hosts
          </p>
          <p className="mt-[0.2rem] mb-0 text-[0.8125rem] leading-snug text-ink-muted">
            SSH host keys Foxinal has accepted (TOFU). Removing an entry asks
            you to trust the server again on the next connect.
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-8"
            aria-label="Refresh trusted hosts"
            disabled={loading || busy}
            onClick={() => void refresh()}
          >
            {loading ? (
              <Spinner size={16} />
            ) : (
              <IconRefresh size={16} stroke={1.75} aria-hidden />
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2 text-[0.72rem]"
            disabled={loading || busy || entries.length === 0}
            onClick={() => setPending({ kind: "clear-all" })}
          >
            Clear all
          </Button>
        </div>
      </div>

      {entries.length > 0 ? (
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search hosts or fingerprints…"
          className="h-9"
          aria-label="Search trusted hosts"
        />
      ) : null}

      {loadError ? (
        <p className="m-0 text-[0.78rem] font-semibold text-destructive">
          {loadError}
        </p>
      ) : null}

      {loading && entries.length === 0 ? (
        <div className="flex items-center gap-2 py-4 text-[0.78rem] text-ink-muted">
          <Spinner size={16} />
          Loading trusted hosts…
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-1 rounded-[var(--radius-sm)] border border-dashed border-line px-3 py-6 text-center">
          <IconServer
            size={22}
            stroke={1.75}
            className="text-ink-muted"
            aria-hidden
          />
          <p className="m-0 text-[0.8rem] font-semibold text-ink">
            {entries.length === 0
              ? "No trusted hosts yet"
              : "No matches"}
          </p>
          <p className="m-0 text-[0.72rem] text-ink-muted">
            {entries.length === 0
              ? "Keys appear here after you connect to SSH hosts."
              : "Try a different search."}
          </p>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {filtered.map((entry) => {
            const label = labelFor(entry);
            const title = hostDisplayLabel(entry);
            return (
              <li
                key={entry.id}
                className={cn(
                  "flex items-start gap-2 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] px-2.5 py-2",
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className="m-0 truncate text-[0.8rem] font-semibold text-ink">
                    {title}
                    {label ? (
                      <span className="ml-1.5 font-medium text-ink-muted">
                        · {label}
                      </span>
                    ) : null}
                  </p>
                  <p className="m-0 mt-0.5 text-[0.7rem] font-medium text-ink-muted">
                    {entry.keyType}
                  </p>
                  <p className="m-0 mt-1 truncate font-mono text-[0.68rem] text-ink-muted">
                    {entry.fingerprint}
                  </p>
                </div>
                <div className="flex shrink-0 gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-7"
                    aria-label={`Copy fingerprint for ${title}`}
                    onClick={() => void copyFingerprint(entry.fingerprint)}
                  >
                    <IconCopy size={15} stroke={1.75} aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Remove trusted host ${title}`}
                    disabled={busy}
                    onClick={() => setPending({ kind: "remove", entry })}
                  >
                    <IconTrash size={15} stroke={1.75} aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDeleteDialog
        open={pending != null}
        busy={busy}
        title={
          pending?.kind === "clear-all"
            ? "Clear all trusted hosts?"
            : "Remove trusted host?"
        }
        message={
          pending?.kind === "clear-all"
            ? "Foxinal will forget every accepted SSH host key. The next connection to each host will ask you to trust it again."
            : `Remove the key for “${pending?.kind === "remove" ? hostDisplayLabel(pending.entry) : ""}”? The next connection will require trusting the host again.`
        }
        icon={<IconTrash size={22} stroke={1.75} aria-hidden />}
        confirmIcon={<IconTrash size={16} stroke={1.75} aria-hidden />}
        onClose={() => {
          if (!busy) setPending(null);
        }}
        onConfirm={() => void confirmPending()}
      />
    </div>
  );
}
