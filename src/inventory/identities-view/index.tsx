import { IconKey, IconPlus, IconTrash } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import type { Identity } from "@/inventory/types";

type IdentitiesViewProps = {
  identities: Identity[];
  onCreate: () => void;
  onEdit: (identity: Identity) => void;
  onDelete: (identity: Identity) => void;
};

export function IdentitiesView({
  identities,
  onCreate,
  onEdit,
  onDelete,
}: IdentitiesViewProps) {
  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3 motion-safe:animate-panel-rise">
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-[var(--control-h)] shrink-0 place-items-center rounded-sm bg-fox/12 text-fox">
            <IconKey size={20} stroke={1.75} />
          </span>
          <div>
            <h1 className="m-0 font-(family-name:--font-brand) text-[1.35rem] leading-tight font-bold tracking-[-0.03em] text-ink">
              Identities
            </h1>
            <p className="m-0 text-[0.82rem] text-ink-muted">
              Reusable usernames, passwords, and keys stored in the local vault.
            </p>
          </div>
        </div>
        <Button type="button" onClick={onCreate}>
          <IconPlus size={16} stroke={1.75} aria-hidden />
          New identity
        </Button>
      </header>

      {identities.length === 0 ? (
        <div className="rounded-md border border-dashed border-line bg-surface/60 p-6 text-sm text-ink-muted">
          No identities yet. Create one, then assign it on a host instead of pasting credentials each time.
        </div>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {identities.map((identity) => (
            <li
              key={identity.id}
              className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2.5"
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => onEdit(identity)}
              >
                <p className="m-0 truncate text-sm font-semibold text-ink">{identity.name}</p>
                <p className="m-0 truncate text-xs text-ink-muted">
                  {identity.username} · {identity.authMethod === "key" ? "SSH key" : "Password"}
                </p>
              </button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Delete ${identity.name}`}
                onClick={() => onDelete(identity)}
              >
                <IconTrash size={16} stroke={1.75} aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
