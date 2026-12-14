import { canMoveItems, type InventoryItem } from "@/inventory/types";

export type DropTarget =
  | { kind: "group"; id: string; valid: boolean; reason?: string }
  | { kind: "crumb"; id: string | null; valid: boolean; reason?: string };

export type DragPointer = { x: number; y: number };

export const ARM_DISTANCE_PX = 6;
export const ARM_DISTANCE_SQ = ARM_DISTANCE_PX * ARM_DISTANCE_PX;
/** Hold time before a valid group drop target opens during drag. */
export const HOVER_OPEN_MS = 1100;
export const EDGE_SCROLL_PX = 48;
export const EDGE_SCROLL_STEP = 14;

/** Resolve inventory drop target under the pointer (pointer DnD — not HTML5). */
export function dropTargetFromPoint(
  x: number,
  y: number,
  movingIds: readonly string[],
  items: InventoryItem[],
): DropTarget | null {
  const moving = new Set(movingIds);

  for (const el of document.elementsFromPoint(x, y)) {
    if (!(el instanceof Element)) continue;
    if (el.closest("[data-fox-drag-preview]")) continue;

    const node = el.closest("[data-fox-drop]");
    if (!(node instanceof HTMLElement)) continue;

    const raw = node.getAttribute("data-fox-drop");
    if (raw === null) continue;

    const kindAttr = node.getAttribute("data-fox-drop-kind");
    if (kindAttr === "crumb") {
      const id = raw === "root" ? null : raw;
      const check = canMoveItems(items, movingIds, id);
      return {
        kind: "crumb",
        id,
        valid: check.ok,
        reason: check.ok ? undefined : check.error,
      };
    }

    if (raw === "root" || moving.has(raw)) continue;

    const check = canMoveItems(items, movingIds, raw);
    return {
      kind: "group",
      id: raw,
      valid: check.ok,
      reason: check.ok ? undefined : check.error,
    };
  }
  return null;
}

/** Scroll the inventory list when the pointer is near its top/bottom edge. */
export function edgeScrollInventory(clientY: number) {
  const el = document.querySelector("[data-fox-inventory-scroll]");
  if (!(el instanceof HTMLElement)) return;

  const rect = el.getBoundingClientRect();
  if (clientY < rect.top || clientY > rect.bottom) return;

  if (clientY - rect.top < EDGE_SCROLL_PX) {
    el.scrollTop -= EDGE_SCROLL_STEP;
  } else if (rect.bottom - clientY < EDGE_SCROLL_PX) {
    el.scrollTop += EDGE_SCROLL_STEP;
  }
}

export function applyDragCursor(invalid: boolean) {
  if (invalid) {
    document.body.dataset.foxDropInvalid = "true";
    document.body.style.cursor = "not-allowed";
  } else {
    delete document.body.dataset.foxDropInvalid;
    document.body.style.cursor = "grabbing";
  }
}
