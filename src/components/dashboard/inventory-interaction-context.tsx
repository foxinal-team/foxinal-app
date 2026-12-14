"use client";

import {
  createContext,
  useContext,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type {
  DragPointer,
  DropTarget,
} from "@/components/dashboard/inventory-drag-utils";
import type { GroupItem, HostItem, InventoryItem } from "@/inventory/types";
import type { InventoryLayout } from "@/inventory/viewPrefs";

export type InventoryInteraction = {
  layout: InventoryLayout;
  selectedIds: readonly string[];
  draggingIds: readonly string[];
  draggingItem: InventoryItem | null;
  dragCount: number;
  dragPointer: DragPointer | null;
  dragArmed: boolean;
  dropTarget: DropTarget | null;
  canPaste: boolean;
  beginPointerDrag: (e: ReactPointerEvent, itemId: string) => void;
  onSelectClick: (e: ReactMouseEvent, itemId: string) => void;
  onClearSelection: () => void;
  onOpenGroup: (groupId: string) => void;
  onRenameGroup: (group: GroupItem) => void;
  onConnectHost: (host: HostItem) => void;
  onOpenSftpHost: (host: HostItem) => void;
  onDuplicateHost: (host: HostItem) => void;
  onEditHost: (host: HostItem) => void;
  onExportItem: (item: InventoryItem) => void;
  onDeleteItem: (item: InventoryItem) => void;
  onCut: (id: string) => void;
  onPasteIntoCurrent: () => void;
  onPasteIntoGroup: (groupId: string) => void;
  onMoveTo: (id: string) => void;
};

const InventoryInteractionContext =
  createContext<InventoryInteraction | null>(null);

export function InventoryInteractionProvider({
  value,
  children,
}: {
  value: InventoryInteraction;
  children: ReactNode;
}) {
  return (
    <InventoryInteractionContext.Provider value={value}>
      {children}
    </InventoryInteractionContext.Provider>
  );
}

export function useInventoryInteraction(): InventoryInteraction {
  const ctx = useContext(InventoryInteractionContext);
  if (!ctx) {
    throw new Error(
      "useInventoryInteraction must be used within InventoryInteractionProvider",
    );
  }
  return ctx;
}
