import {
  IconFileExport,
  IconFolder,
  IconFolderOpen,
  IconPencil,
  IconTrash,
} from "@tabler/icons-react";
import { useInventoryInteraction } from "@/components/dashboard/inventory-interaction-context";
import {
  InventoryCardShell,
  inventoryActionIcon,
  inventoryTypeIcon,
} from "@/components/dashboard/_components/inventory-cards/shell";
import { MoveMenuItems } from "@/components/dashboard/_components/inventory-cards/move-menu";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import type { GroupItem } from "@/inventory/types";
import { cn } from "@/lib/utils";

type GroupCardProps = {
  group: GroupItem;
  location: string | null;
};

export function GroupCard({ group, location }: GroupCardProps) {
  const {
    layout,
    selectedIds,
    draggingIds,
    dropTarget,
    canPaste,
    beginPointerDrag,
    onSelectClick,
    onOpenGroup,
    onRenameGroup,
    onExportItem,
    onDeleteItem,
    onCut,
    onPasteIntoGroup,
    onMoveTo,
  } = useInventoryInteraction();

  const isDropTarget =
    dropTarget?.kind === "group" && dropTarget.id === group.id;
  const dropInvalid = Boolean(isDropTarget && !dropTarget?.valid);
  const dropReason = isDropTarget ? dropTarget?.reason : undefined;
  const btnSize = layout === "grid" ? "size-7" : "size-8";
  const dropTitle =
    isDropTarget && dropInvalid && dropReason
      ? dropReason
      : isDropTarget && !dropInvalid
        ? `Drop to move into “${group.name}”`
        : `Double-click to open ${group.name}`;

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>
          <InventoryCardShell
            layout={layout}
            isDragging={draggingIds.includes(group.id)}
            isSelected={selectedIds.includes(group.id)}
            isDropTarget={isDropTarget}
            dropInvalid={dropInvalid}
            dropId={group.id}
            dropKind="group"
            title={dropTitle}
            itemName={group.name}
            badgeLabel="Group"
            subtitle={location}
            icon={<IconFolder {...inventoryTypeIcon} />}
            iconBgClass="bg-leaf/12 text-[var(--leaf)]"
            onActivate={() => onOpenGroup(group.id)}
            onSelectClick={(e) => onSelectClick(e, group.id)}
            onBeginDrag={(e) => beginPointerDrag(e, group.id)}
            actions={
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Rename ${group.name}`}
                  title="Rename"
                  onClick={() => onRenameGroup(group)}
                >
                  <IconPencil {...inventoryActionIcon} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Export ${group.name}`}
                  title="Export folder"
                  onClick={() => onExportItem(group)}
                >
                  <IconFileExport {...inventoryActionIcon} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    btnSize,
                    "text-destructive hover:bg-destructive/10 hover:text-destructive",
                  )}
                  aria-label={`Delete ${group.name}`}
                  title="Delete"
                  onClick={() => onDeleteItem(group)}
                >
                  <IconTrash {...inventoryActionIcon} aria-hidden />
                </Button>
              </>
            }
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => onOpenGroup(group.id)}>
          <IconFolderOpen size={15} stroke={1.75} aria-hidden />
          Open folder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <MoveMenuItems
          canPaste={canPaste}
          onCut={() => onCut(group.id)}
          onPaste={() => onPasteIntoGroup(group.id)}
          onMoveTo={() => onMoveTo(group.id)}
        />
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => onRenameGroup(group)}>
          <IconPencil size={15} stroke={1.75} aria-hidden />
          Rename
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onExportItem(group)}>
          <IconFileExport size={15} stroke={1.75} aria-hidden />
          Export folder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          onSelect={() => onDeleteItem(group)}
        >
          <IconTrash size={15} stroke={1.75} aria-hidden />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
