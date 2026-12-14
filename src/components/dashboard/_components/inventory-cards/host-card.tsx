import {
  IconCopy,
  IconFileExport,
  IconFolderShare,
  IconPencil,
  IconPlugConnected,
  IconTrash,
} from "@tabler/icons-react";
import { useInventoryInteraction } from "@/components/dashboard/inventory-interaction-context";
import {
  InventoryCardShell,
  inventoryActionIcon,
  inventoryTypeIcon,
} from "@/components/dashboard/_components/inventory-cards/shell";
import { MoveMenuItems } from "@/components/dashboard/_components/inventory-cards/move-menu";
import {
  HostCloudPill,
  HostOsIcon,
  HostOsPill,
} from "@/components/host-badge";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { hostSummary, type HostItem } from "@/inventory/types";
import { cn } from "@/lib/utils";

type HostCardProps = {
  host: HostItem;
  location: string | null;
};

export function HostCard({ host, location }: HostCardProps) {
  const {
    layout,
    selectedIds,
    draggingIds,
    beginPointerDrag,
    onSelectClick,
    onConnectHost,
    onOpenSftpHost,
    onDuplicateHost,
    onEditHost,
    onExportItem,
    onDeleteItem,
    onCut,
    onMoveTo,
  } = useInventoryInteraction();

  const btnSize = layout === "grid" ? "size-7" : "size-8";
  const meta = location
    ? `${location} · ${hostSummary(host)}`
    : hostSummary(host);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>
          <InventoryCardShell
            layout={layout}
            isDragging={draggingIds.includes(host.id)}
            isSelected={selectedIds.includes(host.id)}
            title={`Double-click to connect to ${host.name}`}
            itemName={host.name}
            badgeLabel="Host"
            badges={
              <>
                <HostOsPill host={host} />
                <HostCloudPill host={host} />
              </>
            }
            subtitle={meta}
            icon={<HostOsIcon host={host} {...inventoryTypeIcon} />}
            iconBgClass="bg-fox/12 text-fox"
            onActivate={() => onConnectHost(host)}
            onSelectClick={(e) => onSelectClick(e, host.id)}
            onBeginDrag={(e) => beginPointerDrag(e, host.id)}
            actions={
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Duplicate ${host.name}`}
                  title="Duplicate"
                  onClick={() => onDuplicateHost(host)}
                >
                  <IconCopy {...inventoryActionIcon} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Edit ${host.name}`}
                  title="Edit"
                  onClick={() => onEditHost(host)}
                >
                  <IconPencil {...inventoryActionIcon} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Export ${host.name}`}
                  title="Export host"
                  onClick={() => onExportItem(host)}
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
                  aria-label={`Delete ${host.name}`}
                  title="Delete"
                  onClick={() => onDeleteItem(host)}
                >
                  <IconTrash {...inventoryActionIcon} aria-hidden />
                </Button>
              </>
            }
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => onConnectHost(host)}>
          <IconPlugConnected size={15} stroke={1.75} aria-hidden />
          Connect SSH
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onOpenSftpHost(host)}>
          <IconFolderShare size={15} stroke={1.75} aria-hidden />
          Open SFTP
        </ContextMenuItem>
        <ContextMenuSeparator />
        <MoveMenuItems
          onCut={() => onCut(host.id)}
          onMoveTo={() => onMoveTo(host.id)}
        />
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => onDuplicateHost(host)}>
          <IconCopy size={15} stroke={1.75} aria-hidden />
          Duplicate
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onEditHost(host)}>
          <IconPencil size={15} stroke={1.75} aria-hidden />
          Edit
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onExportItem(host)}>
          <IconFileExport size={15} stroke={1.75} aria-hidden />
          Export host
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          onSelect={() => onDeleteItem(host)}
        >
          <IconTrash size={15} stroke={1.75} aria-hidden />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
