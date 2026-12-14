import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  applyDragCursor,
  ARM_DISTANCE_SQ,
  dropTargetFromPoint,
  edgeScrollInventory,
  HOVER_OPEN_MS,
  type DragPointer,
  type DropTarget,
} from "@/components/dashboard/inventory-drag-utils";
import { commitInventoryMove } from "@/inventory/move-commit";
import {
  findItem,
  selectionMoveRoots,
  type InventoryItem,
} from "@/inventory/types";
import type { MoveItemsResult } from "@/inventory/useInventory";

export type { DragPointer, DropTarget };

type UseInventoryDragArgs = {
  items: InventoryItem[];
  moveItems: (
    itemIds: readonly string[],
    newParentId: string | null,
  ) => MoveItemsResult;
  openGroup: (id: string) => void;
  selectedIds: readonly string[];
  onDragArmed?: (ids: string[]) => void;
};

export function useInventoryDrag({
  items,
  moveItems,
  openGroup,
  selectedIds,
  onDragArmed,
}: UseInventoryDragArgs) {
  const [draggingIds, setDraggingIds] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [dragPointer, setDragPointer] = useState<DragPointer | null>(null);
  const [armed, setArmed] = useState(false);

  const draggingIdsRef = useRef<string[]>([]);
  const dragOriginRef = useRef<DragPointer | null>(null);
  const dragArmedRef = useRef(false);
  const dropTargetRef = useRef<DropTarget | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const captureElRef = useRef<Element | null>(null);
  const hoverOpenTimerRef = useRef<number | null>(null);
  const hoverOpenTargetRef = useRef<string | null>(null);

  const itemsRef = useRef(items);
  const moveItemsRef = useRef(moveItems);
  const openGroupRef = useRef(openGroup);
  const selectedIdsRef = useRef(selectedIds);
  const onDragArmedRef = useRef(onDragArmed);
  itemsRef.current = items;
  moveItemsRef.current = moveItems;
  openGroupRef.current = openGroup;
  selectedIdsRef.current = selectedIds;
  onDragArmedRef.current = onDragArmed;

  const clearHoverOpen = useCallback(() => {
    if (hoverOpenTimerRef.current !== null) {
      window.clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
    hoverOpenTargetRef.current = null;
  }, []);

  const endDragSession = useCallback(() => {
    clearHoverOpen();
    const el = captureElRef.current;
    const pid = activePointerIdRef.current;
    if (el && pid !== null && "releasePointerCapture" in el) {
      try {
        (
          el as Element & { releasePointerCapture: (id: number) => void }
        ).releasePointerCapture(pid);
      } catch {
        /* already released */
      }
    }
    captureElRef.current = null;
    activePointerIdRef.current = null;
    draggingIdsRef.current = [];
    dragOriginRef.current = null;
    dragArmedRef.current = false;
    dropTargetRef.current = null;
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
    delete document.body.dataset.foxDragging;
    delete document.body.dataset.foxDropInvalid;
    setDraggingIds([]);
    setDropTarget(null);
    setDragPointer(null);
    setArmed(false);
  }, [clearHoverOpen]);

  useEffect(() => {
    return () => {
      if (draggingIdsRef.current.length > 0) endDragSession();
    };
  }, [endDragSession]);

  function scheduleHoverOpen(target: DropTarget | null) {
    if (
      !target ||
      target.kind !== "group" ||
      !target.valid ||
      draggingIdsRef.current.includes(target.id)
    ) {
      clearHoverOpen();
      return;
    }

    if (hoverOpenTargetRef.current === target.id) return;

    clearHoverOpen();
    hoverOpenTargetRef.current = target.id;
    const groupId = target.id;
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null;
      openGroupRef.current(groupId);
    }, HOVER_OPEN_MS);
  }

  function beginPointerDrag(e: ReactPointerEvent, itemId: string) {
    if (e.button !== 0) return;
    if (draggingIdsRef.current.length > 0) return;

    e.preventDefault();
    e.stopPropagation();

    const selected = selectedIdsRef.current;
    const ids =
      selected.includes(itemId) && selected.length > 1
        ? selectionMoveRoots(itemsRef.current, selected)
        : [itemId];

    const target = e.currentTarget;
    draggingIdsRef.current = ids;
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
      const activeIds = draggingIdsRef.current;
      if (activeIds.length === 0) return;

      const origin = dragOriginRef.current;
      if (!dragArmedRef.current && origin) {
        const dx = ev.clientX - origin.x;
        const dy = ev.clientY - origin.y;
        if (dx * dx + dy * dy < ARM_DISTANCE_SQ) return;
        dragArmedRef.current = true;
        document.body.dataset.foxDragging = "true";
        document.body.style.cursor = "grabbing";
        setArmed(true);
        setDraggingIds(activeIds);
        onDragArmedRef.current?.(activeIds);
      }
      if (!dragArmedRef.current) return;

      edgeScrollInventory(ev.clientY);
      setDragPointer({ x: ev.clientX, y: ev.clientY });
      const next = dropTargetFromPoint(
        ev.clientX,
        ev.clientY,
        activeIds,
        itemsRef.current,
      );
      dropTargetRef.current = next;
      setDropTarget(next);
      scheduleHoverOpen(next);
      applyDragCursor(Boolean(next && !next.valid));
    };

    const finish = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerIdRef.current) return;

      const activeIds = [...draggingIdsRef.current];
      const wasArmed = dragArmedRef.current;
      const drop =
        wasArmed && activeIds.length > 0
          ? dropTargetFromPoint(
              ev.clientX,
              ev.clientY,
              activeIds,
              itemsRef.current,
            )
          : dropTargetRef.current;

      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("keydown", onKeyDown);
      endDragSession();

      if (activeIds.length === 0 || !wasArmed || !drop || !drop.valid) return;

      commitInventoryMove(
        itemsRef.current,
        activeIds,
        drop.id,
        moveItemsRef.current,
      );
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

  const primaryId = draggingIds[0] ?? null;
  const draggingItem = primaryId
    ? (findItem(items, primaryId) ?? null)
    : null;

  return {
    draggingIds,
    draggingId: primaryId,
    draggingItem,
    dragCount: draggingIds.length,
    dropTarget,
    dragPointer,
    dragArmed: armed,
    beginPointerDrag,
  };
}
