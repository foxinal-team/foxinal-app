import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { canMoveItem, findItem, type InventoryItem } from "@/inventory/types";
import type { SaveResult } from "@/inventory/useInventory";
import { toast } from "@/lib/toast";

export type DropTarget =
  | { kind: "group"; id: string; valid: boolean }
  | { kind: "crumb"; id: string | null; valid: boolean };

export type DragPointer = { x: number; y: number };

const ARM_DISTANCE_PX = 6;
const ARM_DISTANCE_SQ = ARM_DISTANCE_PX * ARM_DISTANCE_PX;

/** Resolve inventory drop target under the pointer (pointer DnD — not HTML5). */
function dropTargetFromPoint(
  x: number,
  y: number,
  activeId: string,
  items: InventoryItem[],
): DropTarget | null {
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
      const check = canMoveItem(items, activeId, id);
      return { kind: "crumb", id, valid: check.ok };
    }

    if (raw === "root" || raw === activeId) continue;

    const check = canMoveItem(items, activeId, raw);
    return { kind: "group", id: raw, valid: check.ok };
  }
  return null;
}

type UseInventoryDragArgs = {
  items: InventoryItem[];
  moveItem: (itemId: string, newParentId: string | null) => SaveResult;
};

export function useInventoryDrag({ items, moveItem }: UseInventoryDragArgs) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [dragPointer, setDragPointer] = useState<DragPointer | null>(null);
  const [armed, setArmed] = useState(false);

  const draggingIdRef = useRef<string | null>(null);
  const dragOriginRef = useRef<DragPointer | null>(null);
  const dragArmedRef = useRef(false);
  const dropTargetRef = useRef<DropTarget | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const captureElRef = useRef<Element | null>(null);

  const itemsRef = useRef(items);
  const moveItemRef = useRef(moveItem);
  itemsRef.current = items;
  moveItemRef.current = moveItem;

  const endDragSession = useCallback(() => {
    const el = captureElRef.current;
    const pid = activePointerIdRef.current;
    if (el && pid !== null && "releasePointerCapture" in el) {
      try {
        (el as Element & { releasePointerCapture: (id: number) => void }).releasePointerCapture(
          pid,
        );
      } catch {
        /* already released */
      }
    }
    captureElRef.current = null;
    activePointerIdRef.current = null;
    draggingIdRef.current = null;
    dragOriginRef.current = null;
    dragArmedRef.current = false;
    dropTargetRef.current = null;
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    delete document.body.dataset.foxDragging;
    delete document.body.dataset.foxDropInvalid;
    setDraggingId(null);
    setDropTarget(null);
    setDragPointer(null);
    setArmed(false);
  }, []);

  useEffect(() => {
    return () => {
      if (draggingIdRef.current) endDragSession();
    };
  }, [endDragSession]);

  function beginPointerDrag(e: ReactPointerEvent, itemId: string) {
    if (e.button !== 0) return;
    if (draggingIdRef.current) return;

    e.preventDefault();
    e.stopPropagation();

    const target = e.currentTarget;
    draggingIdRef.current = itemId;
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
    dragArmedRef.current = false;
    dropTargetRef.current = null;
    activePointerIdRef.current = e.pointerId;
    captureElRef.current = target;

    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }

    document.body.style.userSelect = "none";

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerIdRef.current) return;
      const activeId = draggingIdRef.current;
      if (!activeId) return;

      const origin = dragOriginRef.current;
      if (!dragArmedRef.current && origin) {
        const dx = ev.clientX - origin.x;
        const dy = ev.clientY - origin.y;
        if (dx * dx + dy * dy < ARM_DISTANCE_SQ) return;
        dragArmedRef.current = true;
        document.body.dataset.foxDragging = "true";
        document.body.style.cursor = "grabbing";
        setArmed(true);
        setDraggingId(activeId);
      }
      if (!dragArmedRef.current) return;

      setDragPointer({ x: ev.clientX, y: ev.clientY });
      const next = dropTargetFromPoint(
        ev.clientX,
        ev.clientY,
        activeId,
        itemsRef.current,
      );
      dropTargetRef.current = next;
      setDropTarget(next);
      if (next && !next.valid) {
        document.body.dataset.foxDropInvalid = "true";
        document.body.style.cursor = "not-allowed";
      } else {
        delete document.body.dataset.foxDropInvalid;
        document.body.style.cursor = "grabbing";
      }
    };

    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerIdRef.current) return;

      const activeId = draggingIdRef.current;
      const wasArmed = dragArmedRef.current;
      const target =
        wasArmed && activeId
          ? dropTargetFromPoint(
              ev.clientX,
              ev.clientY,
              activeId,
              itemsRef.current,
            )
          : dropTargetRef.current;

      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("keydown", onKeyDown);
      endDragSession();

      if (!activeId || !wasArmed || !target || !target.valid) return;

      const newParentId = target.id;
      const moved = findItem(itemsRef.current, activeId);
      const result = moveItemRef.current(activeId, newParentId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const dest =
        newParentId === null
          ? "All"
          : (findItem(itemsRef.current, newParentId)?.name ?? "group");
      toast.success(
        moved ? `Moved “${moved.name}” into ${dest}.` : "Item moved.",
      );
      /* Stay in the current folder (Finder-style) — item simply leaves this view. */
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("keydown", onKeyDown);
      endDragSession();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("keydown", onKeyDown);
  }

  const draggingItem = draggingId
    ? (findItem(items, draggingId) ?? null)
    : null;

  return {
    draggingId,
    draggingItem,
    dropTarget,
    dragPointer,
    dragArmed: armed,
    beginPointerDrag,
  };
}
