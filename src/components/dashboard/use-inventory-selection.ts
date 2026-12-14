import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { commitInventoryMove } from "@/inventory/move-commit";
import {
  findItem,
  selectionMoveRoots,
  type InventoryItem,
} from "@/inventory/types";
import type { MoveItemsResult } from "@/inventory/useInventory";
import { toast } from "@/lib/toast";

type UseInventorySelectionArgs = {
  items: InventoryItem[];
  currentGroupId: string | null;
  visibleIds: readonly string[];
  moveItems: (
    itemIds: readonly string[],
    newParentId: string | null,
  ) => MoveItemsResult;
  /** When false, keyboard cut/paste/select-all are ignored. */
  shortcutsEnabled: boolean;
};

export function useInventorySelection({
  items,
  currentGroupId,
  visibleIds,
  moveItems,
  shortcutsEnabled,
}: UseInventorySelectionArgs) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboardIds, setClipboardIds] = useState<string[] | null>(null);
  const [moveToIds, setMoveToIds] = useState<string[] | null>(null);
  const selectionAnchorRef = useRef<string | null>(null);

  useEffect(() => {
    setSelectedIds([]);
    selectionAnchorRef.current = null;
  }, [currentGroupId]);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
    selectionAnchorRef.current = null;
  }, []);

  const selectIds = useCallback((ids: string[]) => {
    setSelectedIds(ids);
    selectionAnchorRef.current = ids[0] ?? null;
  }, []);

  const handleSelectClick = useCallback(
    (e: ReactMouseEvent, itemId: string) => {
      const multi = e.metaKey || e.ctrlKey;
      const range = e.shiftKey;

      if (range && selectionAnchorRef.current) {
        const anchor = selectionAnchorRef.current;
        const a = visibleIds.indexOf(anchor);
        const b = visibleIds.indexOf(itemId);
        if (a >= 0 && b >= 0) {
          const [lo, hi] = a < b ? [a, b] : [b, a];
          setSelectedIds(visibleIds.slice(lo, hi + 1));
          return;
        }
      }

      if (multi) {
        setSelectedIds((prev) =>
          prev.includes(itemId)
            ? prev.filter((id) => id !== itemId)
            : [...prev, itemId],
        );
        selectionAnchorRef.current = itemId;
        return;
      }

      selectIds([itemId]);
    },
    [selectIds, visibleIds],
  );

  const resolveActingIds = useCallback(
    (id: string) => {
      if (selectedIds.includes(id) && selectedIds.length > 1) {
        return selectionMoveRoots(items, selectedIds);
      }
      return [id];
    },
    [items, selectedIds],
  );

  const handleCut = useCallback(
    (id: string) => {
      const ids = resolveActingIds(id);
      setClipboardIds(ids);
      selectIds(ids);
      toast.message(
        ids.length === 1
          ? `Cut “${findItem(items, ids[0])?.name ?? "item"}”.`
          : `Cut ${ids.length} items.`,
        "Paste into a folder or press ⌘V / Ctrl+V.",
      );
    },
    [items, resolveActingIds, selectIds],
  );

  const handlePasteInto = useCallback(
    (parentId: string | null) => {
      if (!clipboardIds || clipboardIds.length === 0) {
        toast.error("Nothing to paste.");
        return;
      }
      const ok = commitInventoryMove(
        items,
        clipboardIds,
        parentId,
        moveItems,
      );
      if (!ok) return;
      setClipboardIds(null);
      clearSelection();
    },
    [clearSelection, clipboardIds, items, moveItems],
  );

  const handleMoveTo = useCallback(
    (id: string) => {
      setMoveToIds(resolveActingIds(id));
    },
    [resolveActingIds],
  );

  const commitMoveTo = useCallback(
    (parentId: string | null) => {
      if (!moveToIds || moveToIds.length === 0) {
        setMoveToIds(null);
        return;
      }
      const ids = moveToIds;
      setMoveToIds(null);
      const ok = commitInventoryMove(items, ids, parentId, moveItems);
      if (ok) clearSelection();
    },
    [clearSelection, items, moveItems, moveToIds],
  );

  const closeMoveTo = useCallback(() => setMoveToIds(null), []);

  useEffect(() => {
    if (!shortcutsEnabled) return;

    function onKeyDown(e: KeyboardEvent) {
      if (moveToIds !== null) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (e.key === "Escape") {
        if (selectedIds.length > 0) {
          e.preventDefault();
          clearSelection();
        }
        return;
      }

      if (!mod || e.altKey) return;

      if (key === "a" && !e.shiftKey) {
        e.preventDefault();
        selectIds([...visibleIds]);
        return;
      }

      if (key === "x" && !e.shiftKey) {
        if (selectedIds.length === 0) return;
        e.preventDefault();
        handleCut(selectedIds[0]!);
        return;
      }

      if (key === "v" && !e.shiftKey) {
        if (!clipboardIds?.length) return;
        e.preventDefault();
        handlePasteInto(currentGroupId);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    clearSelection,
    clipboardIds,
    currentGroupId,
    handleCut,
    handlePasteInto,
    moveToIds,
    selectIds,
    selectedIds,
    shortcutsEnabled,
    visibleIds,
  ]);

  return {
    selectedIds,
    clipboardIds,
    canPaste: Boolean(clipboardIds?.length),
    moveToIds,
    handleSelectClick,
    clearSelection,
    selectIds,
    handleCut,
    handlePasteInto,
    handleMoveTo,
    commitMoveTo,
    closeMoveTo,
  };
}
