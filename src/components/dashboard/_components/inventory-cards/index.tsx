import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import {
  IconChevronRight,
  IconCopy,
  IconFileExport,
  IconFolder,
  IconFolderOpen,
  IconFolderShare,
  IconGripVertical,
  IconPencil,
  IconPlugConnected,
  IconTrash,
} from "@tabler/icons-react";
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
import { hostSummary, type GroupItem, type HostItem } from "@/inventory/types";
import type { InventoryLayout } from "@/inventory/viewPrefs";
import { cn } from "@/lib/utils";

const actionIcon = { size: 16, stroke: 1.75 } as const;
const typeIcon = { size: 20, stroke: 1.75 } as const;

type InventoryCardShellProps = {
  layout: InventoryLayout;
  isDragging: boolean;
  isDropTarget?: boolean;
  dropId?: string;
  dropKind?: "group";
  title: string;
  itemName: string;
  badgeLabel: string;
  badges?: ReactNode;
  subtitle: string | null;
  icon: ReactNode;
  iconBgClass: string;
  actions: ReactNode;
  dropInvalid?: boolean;
  onActivate: () => void;
  onBeginDrag: (e: ReactPointerEvent) => void;
};

function InventoryCardShell({
  layout,
  isDragging,
  isDropTarget = false,
  dropInvalid = false,
  dropId,
  dropKind,
  title,
  itemName,
  badgeLabel,
  badges,
  subtitle,
  icon,
  iconBgClass,
  actions,
  onActivate,
  onBeginDrag,
}: InventoryCardShellProps) {
  const isGrid = layout === "grid";

  function activateUnlessAction(e: ReactMouseEvent | ReactKeyboardEvent) {
    if ((e.target as HTMLElement).closest("[data-fox-card-action]")) return;
    onActivate();
  }

  const body = (
    <div
      className={cn(
        "flex min-w-0 flex-1 items-center gap-2.5 text-left text-ink",
        isGrid ? "pt-1.5 pb-0.5" : "px-1 py-2",
      )}
    >
      <span
        className={cn("grid size-9 shrink-0 place-items-center rounded-sm", iconBgClass)}
        aria-hidden
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[0.72rem] font-semibold tracking-wide text-ink-muted">
            {badgeLabel}
          </span>
          {badges}
        </span>
        <span className="truncate text-[0.9rem] font-bold text-ink">{itemName}</span>
        {subtitle ? (
          <span className="truncate text-[0.75rem] text-ink-muted">{subtitle}</span>
        ) : null}
      </span>
      {dropKind === "group" ? (
        <IconChevronRight
          size={15}
          stroke={1.75}
          aria-hidden
          className="shrink-0 text-ink-muted/70 opacity-0 transition-all duration-150 group-hover/card:translate-x-0.5 group-hover/card:opacity-100 group-focus-within/card:opacity-100 [@media(hover:none)]:opacity-100"
        />
      ) : null}
    </div>
  );

  const dragHandle = (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(
        "shrink-0 cursor-grab text-ink-muted active:cursor-grabbing",
        isGrid ? "size-7" : "size-8",
      )}
      title="Drag to move"
      aria-label={`Drag ${itemName} to move`}
      tabIndex={-1}
      data-fox-card-action={isGrid ? undefined : ""}
      onPointerDown={onBeginDrag}
      onDoubleClick={isGrid ? undefined : (e) => e.stopPropagation()}
    >
      <IconGripVertical {...actionIcon} aria-hidden />
    </Button>
  );

  return (
    <div
      className={cn(
        "group/card flex cursor-pointer select-none rounded-md border border-line bg-surface shadow-(--shadow-sm) backdrop-blur-[var(--blur-sm)] transition-[border-color,background-color,box-shadow,transform,opacity] duration-150 ease-[var(--ease-fox)] hover:-translate-y-px hover:border-fox/35 hover:bg-surface/90 active:scale-[0.99] focus-visible:border-fox/55 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        isGrid ? "flex-col items-stretch p-2" : "items-center gap-0.5 p-1",
        isDragging && "opacity-40 scale-[0.98]",
        isDropTarget &&
          !dropInvalid &&
          "border-fox/55 bg-fox/10 outline outline-dashed outline-fox/45",
        isDropTarget &&
          dropInvalid &&
          "border-destructive/45 bg-destructive/8 outline outline-dashed outline-destructive/40",
      )}
      role="listitem"
      tabIndex={0}
      data-fox-drop={dropId}
      data-fox-drop-kind={dropKind}
      title={title}
      aria-label={title}
      onDoubleClick={activateUnlessAction}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activateUnlessAction(e);
        }
      }}
    >
      {isGrid ? (
        <>
          <div
            className="flex items-center justify-between gap-1"
            data-fox-card-action=""
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {dragHandle}
            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover/card:opacity-100 group-focus-within/card:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
              {actions}
            </div>
          </div>
          {body}
        </>
      ) : (
        <>
          {dragHandle}
          {body}
          <div
            className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover/card:opacity-100 group-focus-within/card:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100"
            data-fox-card-action=""
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {actions}
          </div>
        </>
      )}
    </div>
  );
}

type GroupCardProps = {
  group: GroupItem;
  layout: InventoryLayout;
  location: string | null;
  isDragging: boolean;
  isDropTarget: boolean;
  dropInvalid?: boolean;
  onOpen: (groupId: string) => void;
  onRename: (group: GroupItem) => void;
  onExport: (group: GroupItem) => void;
  onDelete: (group: GroupItem) => void;
  onBeginDrag: (e: ReactPointerEvent, id: string) => void;
};

export function GroupCard({
  group,
  layout,
  location,
  isDragging,
  isDropTarget,
  dropInvalid = false,
  onOpen,
  onRename,
  onExport,
  onDelete,
  onBeginDrag,
}: GroupCardProps) {
  const btnSize = layout === "grid" ? "size-7" : "size-8";

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>
          <InventoryCardShell
            layout={layout}
            isDragging={isDragging}
            isDropTarget={isDropTarget}
            dropInvalid={dropInvalid}
            dropId={group.id}
            dropKind="group"
            title={`Double-click to open ${group.name}`}
            itemName={group.name}
            badgeLabel="Group"
            subtitle={location}
            icon={<IconFolder {...typeIcon} />}
            iconBgClass="bg-leaf/12 text-[var(--leaf)]"
            onActivate={() => onOpen(group.id)}
            onBeginDrag={(e) => onBeginDrag(e, group.id)}
            actions={
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Rename ${group.name}`}
                  title="Rename"
                  onClick={() => onRename(group)}
                >
                  <IconPencil {...actionIcon} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Export ${group.name}`}
                  title="Export folder"
                  onClick={() => onExport(group)}
                >
                  <IconFileExport {...actionIcon} aria-hidden />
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
                  onClick={() => onDelete(group)}
                >
                  <IconTrash {...actionIcon} aria-hidden />
                </Button>
              </>
            }
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onSelect={() => onOpen(group.id)}>
          <IconFolderOpen size={15} stroke={1.75} aria-hidden />
          Open folder
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onRename(group)}>
          <IconPencil size={15} stroke={1.75} aria-hidden />
          Rename
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onExport(group)}>
          <IconFileExport size={15} stroke={1.75} aria-hidden />
          Export folder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          onSelect={() => onDelete(group)}
        >
          <IconTrash size={15} stroke={1.75} aria-hidden />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

type HostCardProps = {
  host: HostItem;
  layout: InventoryLayout;
  location: string | null;
  isDragging: boolean;
  onConnect: (host: HostItem) => void;
  onOpenSftp: (host: HostItem) => void;
  onDuplicate: (host: HostItem) => void;
  onEdit: (host: HostItem) => void;
  onExport: (host: HostItem) => void;
  onDelete: (host: HostItem) => void;
  onBeginDrag: (e: ReactPointerEvent, id: string) => void;
};

export function HostCard({
  host,
  layout,
  location,
  isDragging,
  onConnect,
  onOpenSftp,
  onDuplicate,
  onEdit,
  onExport,
  onDelete,
  onBeginDrag,
}: HostCardProps) {
  const btnSize = layout === "grid" ? "size-7" : "size-8";
  const meta = location ? `${location} · ${hostSummary(host)}` : hostSummary(host);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>
          <InventoryCardShell
            layout={layout}
            isDragging={isDragging}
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
            icon={<HostOsIcon host={host} {...typeIcon} />}
            iconBgClass="bg-fox/12 text-fox"
            onActivate={() => onConnect(host)}
            onBeginDrag={(e) => onBeginDrag(e, host.id)}
            actions={
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Duplicate ${host.name}`}
                  title="Duplicate"
                  onClick={() => onDuplicate(host)}
                >
                  <IconCopy {...actionIcon} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Edit ${host.name}`}
                  title="Edit"
                  onClick={() => onEdit(host)}
                >
                  <IconPencil {...actionIcon} aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={btnSize}
                  aria-label={`Export ${host.name}`}
                  title="Export host"
                  onClick={() => onExport(host)}
                >
                  <IconFileExport {...actionIcon} aria-hidden />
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
                  onClick={() => onDelete(host)}
                >
                  <IconTrash {...actionIcon} aria-hidden />
                </Button>
              </>
            }
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onSelect={() => onConnect(host)}>
          <IconPlugConnected size={15} stroke={1.75} aria-hidden />
          Connect SSH
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onOpenSftp(host)}>
          <IconFolderShare size={15} stroke={1.75} aria-hidden />
          Open SFTP
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => onDuplicate(host)}>
          <IconCopy size={15} stroke={1.75} aria-hidden />
          Duplicate
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onEdit(host)}>
          <IconPencil size={15} stroke={1.75} aria-hidden />
          Edit
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onExport(host)}>
          <IconFileExport size={15} stroke={1.75} aria-hidden />
          Export host
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          onSelect={() => onDelete(host)}
        >
          <IconTrash size={15} stroke={1.75} aria-hidden />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
