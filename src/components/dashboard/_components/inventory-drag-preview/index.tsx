"use client";

import { IconFolder, IconServer } from "@tabler/icons-react";
import { createPortal } from "react-dom";
import type { DragPointer } from "@/components/dashboard/inventory-drag-utils";
import type { InventoryItem } from "@/inventory/types";
import { cn } from "@/lib/utils";

type InventoryDragPreviewProps = {
  item: InventoryItem;
  pointer: DragPointer;
  dropValid: boolean | null;
  count?: number;
};

/** Floating ghost that follows the pointer while rearranging inventory. */
export function InventoryDragPreview({
  item,
  pointer,
  dropValid,
  count = 1,
}: InventoryDragPreviewProps) {
  if (typeof document === "undefined") return null;

  const isGroup = item.kind === "group";

  return createPortal(
    <div
      data-fox-drag-preview=""
      className={cn(
        "pointer-events-none fixed z-[200] flex max-w-[14rem] items-center gap-2 rounded-md border px-2.5 py-1.5 shadow-[var(--panel-shadow)] backdrop-blur-md",
        dropValid === false
          ? "border-destructive/50 bg-destructive/15 text-ink"
          : "border-fox/40 bg-surface-solid/95 text-ink",
      )}
      style={{
        left: pointer.x + 14,
        top: pointer.y + 12,
      }}
      aria-hidden
    >
      <span
        className={cn(
          "relative grid size-7 shrink-0 place-items-center rounded-sm",
          isGroup ? "bg-leaf/12 text-[var(--leaf)]" : "bg-fox/12 text-fox",
        )}
      >
        {isGroup ? (
          <IconFolder size={15} stroke={1.75} />
        ) : (
          <IconServer size={15} stroke={1.75} />
        )}
        {count > 1 ? (
          <span className="absolute -top-1.5 -right-1.5 grid min-w-4 place-items-center rounded-full bg-fox px-1 text-[0.65rem] font-bold leading-none text-white">
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </span>
      <span className="truncate text-[0.8125rem] font-semibold">
        {count > 1 ? `${count} items` : item.name}
      </span>
    </div>,
    document.body,
  );
}
