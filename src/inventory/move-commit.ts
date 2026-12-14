import { findItem, type InventoryItem } from "@/inventory/types";
import type { MoveItemsResult, MoveUndo } from "@/inventory/useInventory";
import { toast } from "@/lib/toast";

export type MoveItemsFn = (
  itemIds: readonly string[],
  newParentId: string | null,
) => MoveItemsResult;

/** Destination label for move toasts (`All` or group name). */
export function moveDestinationLabel(
  items: InventoryItem[],
  parentId: string | null,
): string {
  if (parentId === null) return "All";
  return findItem(items, parentId)?.name ?? "group";
}

/** Success copy for one or many moved items. */
export function movedItemsMessage(
  items: InventoryItem[],
  undos: MoveUndo[],
  destLabel: string,
): string {
  const count = undos.length;
  const primary = findItem(items, undos[0]?.id ?? "");
  if (count === 1 && primary) {
    return `Moved “${primary.name}” into ${destLabel}.`;
  }
  return `Moved ${count} items into ${destLabel}.`;
}

export function toastMovedWithUndo(
  message: string,
  undos: MoveUndo[],
  moveItems: MoveItemsFn,
) {
  toast.success(message, {
    duration: 6500,
    action: {
      label: "Undo",
      onClick: () => {
        let failed = false;
        for (const u of undos) {
          const result = moveItems([u.id], u.previousParentId);
          if (!result.ok) failed = true;
        }
        if (failed) toast.error("Could not undo the move.");
        else toast.success("Move undone.");
      },
    },
  });
}

/**
 * Run a move and show success+Undo or error toast.
 * Returns whether the move succeeded.
 */
export function commitInventoryMove(
  items: InventoryItem[],
  itemIds: readonly string[],
  newParentId: string | null,
  moveItems: MoveItemsFn,
): boolean {
  const result = moveItems(itemIds, newParentId);
  if (!result.ok) {
    toast.error(result.error);
    return false;
  }
  const dest = moveDestinationLabel(items, newParentId);
  toastMovedWithUndo(
    movedItemsMessage(items, result.undos, dest),
    result.undos,
    moveItems,
  );
  return true;
}
