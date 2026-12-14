import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import {
  IconChevronRight,
  IconCopy,
  IconCut,
  IconFileExport,
  IconFolder,
  IconFolderOpen,
  IconFolderShare,
  IconFolders,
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
  isSelected?: boolean;
  isDropTarget?: boolean;
  dropInvalid?: boolean;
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
  onActivate: () => void;
  onSelectClick: (e: ReactMouseEvent) => void;
  onBeginDrag: (e: ReactPointerEvent) => void;
};

function InventoryCardShell({
  layout,
  isDragging,
  isSelected = false,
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
  onSelectClick,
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
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-sm",
          iconBgClass,
        )}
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
        <span className="truncate text-[0.9rem] font-bold text-ink">
          {itemName}
        </span>
        {subtitle ? (
          <span className="truncate text-[0.75rem] text-ink-muted">
            {subtitle}
          </span>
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
        isSelected &&
          !isDropTarget &&
          "border-fox/45 bg-fox/8 ring-1 ring-fox/25",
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
      aria-selected={isSelected}
      data-fox-drop={dropId}
      data-fox-drop-kind={dropKind}
      title={title}
      aria-label={title}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("[data-fox-card-action]")) return;
        onSelectClick(e);
      }}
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

type MoveMenuProps = {
  canPaste?: boolean;
  onCut: () => void;
  onMoveTo: () => void;
  onPaste?: () => void;
};

function MoveMenuItems({
  canPaste = false,
  onCut,
  onMoveTo,
  onPaste,
}: MoveMenuProps) {
  return (
    <>
      <ContextMenuItem onSelect={onCut}>
        <IconCut size={15} stroke={1.75} aria-hidden />
        Cut
      </ContextMenuItem>
      {onPaste ? (
        <ContextMenuItem disabled={!canPaste} onSelect={onPaste}>
          <IconFolders size={15} stroke={1.75} aria-hidden />
          Paste into
        </ContextMenuItem>
      ) : null}
      <ContextMenuItem onSelect={onMoveTo}>
        <IconFolderShare size={15} stroke={1.75} aria-hidden />
        Move to…
      </ContextMenuItem>
    </>
  );
}

type GroupCardProps = {
  group: GroupItem;
  layout: InventoryLayout;
  location: string | null;
  isDragging: boolean;
  isSelected: boolean;
  isDropTarget: boolean;
  dropInvalid?: boolean;
  dropReason?: string;
  canPaste: boolean;
  onOpen: (groupId: string) => void;
  onRename: (group: GroupItem) => void;
  onExport: (group: GroupItem) => void;
  onDelete: (group: GroupItem) => void;
  onSelectClick: (e: ReactMouseEvent, id: string) => void;
  onBeginDrag: (e: ReactPointerEvent, id: string) => void;
  onCut: (id: string) => void;
  onPasteInto: (groupId: string) => void;
  onMoveTo: (id: string) => void;
};

export function GroupCard({
  group,
  layout,
  location,
  isDragging,
  isSelected,
  isDropTarget,
  dropInvalid = false,
  dropReason,
  canPaste,
  onOpen,
  onRename,
  onExport,
  onDelete,
  onSelectClick,
  onBeginDrag,
  onCut,
  onPasteInto,
  onMoveTo,
}: GroupCardProps) {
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
            isDragging={isDragging}
            isSelected={isSelected}
            isDropTarget={isDropTarget}
            dropInvalid={dropInvalid}
            dropId={group.id}
            dropKind="group"
            title={dropTitle}
            itemName={group.name}
            badgeLabel="Group"
            subtitle={location}
            icon={<IconFolder {...typeIcon} />}
            iconBgClass="bg-leaf/12 text-[var(--leaf)]"
            onActivate={() => onOpen(group.id)}
            onSelectClick={(e) => onSelectClick(e, group.id)}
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
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => onOpen(group.id)}>
          <IconFolderOpen size={15} stroke={1.75} aria-hidden />
          Open folder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <MoveMenuItems
          canPaste={canPaste}
          onCut={() => onCut(group.id)}
          onPaste={() => onPasteInto(group.id)}
          onMoveTo={() => onMoveTo(group.id)}
        />
        <ContextMenuSeparator />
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
  isSelected: boolean;
  onConnect: (host: HostItem) => void;
  onOpenSftp: (host: HostItem) => void;
  onDuplicate: (host: HostItem) => void;
  onEdit: (host: HostItem) => void;
  onExport: (host: HostItem) => void;
  onDelete: (host: HostItem) => void;
  onSelectClick: (e: ReactMouseEvent, id: string) => void;
  onBeginDrag: (e: ReactPointerEvent, id: string) => void;
  onCut: (id: string) => void;
  onMoveTo: (id: string) => void;
};

export function HostCard({
  host,
  layout,
  location,
  isDragging,
  isSelected,
  onConnect,
  onOpenSftp,
  onDuplicate,
  onEdit,
  onExport,
  onDelete,
  onSelectClick,
  onBeginDrag,
  onCut,
  onMoveTo,
}: HostCardProps) {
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
            isDragging={isDragging}
            isSelected={isSelected}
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
            onSelectClick={(e) => onSelectClick(e, host.id)}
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
      <ContextMenuContent className="w-52">
        <ContextMenuItem onSelect={() => onConnect(host)}>
          <IconPlugConnected size={15} stroke={1.75} aria-hidden />
          Connect SSH
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => onOpenSftp(host)}>
          <IconFolderShare size={15} stroke={1.75} aria-hidden />
          Open SFTP
        </ContextMenuItem>
        <ContextMenuSeparator />
        <MoveMenuItems
          onCut={() => onCut(host.id)}
          onMoveTo={() => onMoveTo(host.id)}
        />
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
