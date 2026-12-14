"use client";

import { useEffect, useMemo, useState } from "react";
import { IconFolder, IconFolders } from "@tabler/icons-react";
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
import {
  canMoveItems,
  findItem,
  type InventoryItem,
} from "@/inventory/types";
import { cn } from "@/lib/utils";

type MoveToDialogProps = {
  open: boolean;
  items: InventoryItem[];
  movingIds: string[];
  onClose: () => void;
  onMove: (parentId: string | null) => void;
};

type DestOption = {
  id: string | null;
  label: string;
  depth: number;
  disabled: boolean;
  reason?: string;
};

function groupDestinations(
  items: InventoryItem[],
  movingIds: string[],
): DestOption[] {
  const groups = items
    .filter((item) => item.kind === "group")
    .slice()
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );

  const byParent = new Map<string | null, typeof groups>();
  for (const group of groups) {
    const list = byParent.get(group.parentId) ?? [];
    list.push(group);
    byParent.set(group.parentId, list);
  }

  const options: DestOption[] = [];

  const rootCheck = canMoveItems(items, movingIds, null);
  options.push({
    id: null,
    label: "All",
    depth: 0,
    disabled: !rootCheck.ok,
    reason: rootCheck.ok ? undefined : rootCheck.error,
  });

  function walk(parentId: string | null, depth: number) {
    const children = byParent.get(parentId) ?? [];
    for (const group of children) {
      const check = canMoveItems(items, movingIds, group.id);
      options.push({
        id: group.id,
        label: group.name,
        depth: depth + 1,
        disabled: !check.ok,
        reason: check.ok ? undefined : check.error,
      });
      walk(group.id, depth + 1);
    }
  }

  walk(null, 0);
  return options;
}

export function MoveToDialog({
  open,
  items,
  movingIds,
  onClose,
  onMove,
}: MoveToDialogProps) {
  const options = useMemo(
    () => (open ? groupDestinations(items, movingIds) : []),
    [open, items, movingIds],
  );
  const [selected, setSelected] = useState<string | null | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!open) return;
    const firstValid = options.find((o) => !o.disabled);
    setSelected(firstValid ? firstValid.id : undefined);
  }, [open, options]);

  const primary = movingIds[0] ? findItem(items, movingIds[0]) : null;
  const count = movingIds.length;
  const title =
    count === 1 && primary
      ? `Move “${primary.name}”`
      : `Move ${count} items`;

  const canSubmit =
    selected !== undefined &&
    options.some((o) => o.id === selected && !o.disabled);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent size="default" showCloseButton>
        <DialogHeader>
          <DialogIcon>
            <IconFolders size={22} stroke={1.75} />
          </DialogIcon>
          <div>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              Choose a folder. Nested groups stay with their parent when
              selected together.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div
          className="max-h-64 space-y-0.5 overflow-y-auto rounded-sm border border-line bg-[var(--field-bg)] p-1 [scrollbar-width:thin]"
          role="listbox"
          aria-label="Destination folder"
        >
          {options.map((option) => (
            <button
              key={option.id ?? "root"}
              type="button"
              role="option"
              aria-selected={selected === option.id}
              disabled={option.disabled}
              title={option.reason}
              className={cn(
                "flex w-full items-center gap-2 rounded-xs px-2 py-1.5 text-left text-[0.8125rem] font-medium transition-colors",
                option.disabled
                  ? "cursor-not-allowed text-ink-muted/55"
                  : "text-ink hover:bg-foreground/5",
                selected === option.id &&
                  !option.disabled &&
                  "bg-fox/12 text-fox",
              )}
              style={{ paddingInlineStart: `${0.5 + option.depth * 0.75}rem` }}
              onClick={() => setSelected(option.id)}
            >
              <IconFolder
                size={15}
                stroke={1.75}
                className="shrink-0 opacity-70"
                aria-hidden
              />
              <span className="truncate">{option.label}</span>
            </button>
          ))}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              if (!canSubmit || selected === undefined) return;
              onMove(selected);
            }}
          >
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
