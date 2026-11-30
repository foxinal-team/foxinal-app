import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react";
import { canMoveItem, type InventoryItem } from "@/inventory/types";
import type { SaveResult } from "@/inventory/useInventory";
import { toast } from "@/lib/toast";

export type DropTarget =
  | { kind: "group"; id: string }
  | { kind: "crumb"; id: string | null };

/** Resolve inventory drop target under the pointer (pointer DnD — not HTML5). */
function dropTargetFromPoint(x: number, y: number): DropTarget | null {
  for (const el of document.elementsFromPoint(x, y)) {
    if (!(el instanceof Element)) continue;
    const node = el.closest("[data-fox-drop]");
    if (!(node instanceof HTMLElement)) continue;
    const raw = node.getAttribute("data-fox-drop");
    if (raw === null) continue;
    const kindAttr = node.getAttribute("data-fox-drop-kind");
    if (kindAttr === "crumb") {
      return { kind: "crumb", id: raw === "root" ? null : raw };
    }
    if (raw === "root") continue;
    return { kind: "group", id: raw };
  }
  return null;
}

type UseInventoryDragArgs = {
  items: InventoryItem[];
  moveItem: (itemId: string, newParentId: string | null) => SaveResult;
  openGroup: (groupId: string) => void;
  goToRoot: () => void;
};

export function useInventoryDrag({
  items,
  moveItem,
  openGroup,
  goToRoot,
}: UseInventoryDragArgs) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const dragArmedRef = useRef(false);

  const itemsRef = useRef(items);
  const moveItemRef = useRef(moveItem);
  const openGroupRef = useRef(openGroup);
  const goToRootRef = useRef(goToRoot);
  itemsRef.current = items;
  moveItemRef.current = moveItem;
  openGroupRef.current = openGroup;
  goToRootRef.current = goToRoot;

  function beginPointerDrag(e: ReactPointerEvent, itemId: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    draggingIdRef.current = itemId;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
    dragArmedRef.current = false;
    setDraggingId(itemId);
    setDropTarget(null);
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    document.body.dataset.foxDragging = "true";

    const cleanup = () => {
      document.body.style.userSelect = prevUserSelect;
      delete document.body.dataset.foxDragging;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };

    const onMove = (ev: PointerEvent) => {
      const activeId = draggingIdRef.current;
      if (!activeId) return;

      const origin = dragOriginRef.current;
      if (!dragArmedRef.current && origin) {
        const dx = ev.clientX - origin.x;
        const dy = ev.clientY - origin.y;
        if (dx * dx + dy * dy < 25) return;
        dragArmedRef.current = true;
      }
      if (!dragArmedRef.current) return;

      const target = dropTargetFromPoint(ev.clientX, ev.clientY);
      if (!target || (target.kind === "group" && target.id === activeId)) {
        setDropTarget(null);
        return;
      }

      const check = canMoveItem(itemsRef.current, activeId, target.id);
      setDropTarget(check.ok ? target : null);
    };

    const finish = (ev: PointerEvent) => {
      const activeId = draggingIdRef.current;
      const armed = dragArmedRef.current;
      const target = armed ? dropTargetFromPoint(ev.clientX, ev.clientY) : null;

      draggingIdRef.current = null;
      dragOriginRef.current = null;
      dragArmedRef.current = false;
      cleanup();
      setDraggingId(null);
      setDropTarget(null);

      if (!activeId || !armed || !target) return;
      if (target.kind === "group" && target.id === activeId) return;

      const newParentId = target.id;
      const moved = itemsRef.current.find((item) => item.id === activeId);
      const result = moveItemRef.current(activeId, newParentId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const dest =
        newParentId === null
          ? "All"
          : (itemsRef.current.find((item) => item.id === newParentId)?.name ??
            "group");
      toast.success(
        moved ? `Moved “${moved.name}” into ${dest}.` : "Item moved.",
      );

      if (newParentId === null) goToRootRef.current();
      else openGroupRef.current(newParentId);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  return { draggingId, dropTarget, beginPointerDrag };
}
