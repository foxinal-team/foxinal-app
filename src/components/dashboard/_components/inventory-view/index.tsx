import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  RefObject,
} from "react";
import {
  IconChevronRight,
  IconDots,
  IconFileExport,
  IconFileImport,
  IconFolder,
  IconFolderPlus,
  IconFolders,
  IconLayoutGrid,
  IconLayoutList,
  IconSearch,
  IconServerSpark,
  IconSortAscendingLetters,
  IconSortDescendingLetters,
  IconX,
} from "@tabler/icons-react";
import { GroupCard, HostCard } from "@/components/dashboard/_components/inventory-cards";
import { InventoryDragPreview } from "@/components/dashboard/_components/inventory-drag-preview";
import type {
  DragPointer,
  DropTarget,
} from "@/components/dashboard/use-inventory-drag";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  relativeLocationLabel,
  type GroupItem,
  type HostItem,
  type InventoryItem,
} from "@/inventory/types";
import type { InventoryLayout, InventorySort } from "@/inventory/viewPrefs";
import { cn } from "@/lib/utils";

const iconProps = { size: 18, stroke: 1.75 } as const;

type InventoryViewProps = {
  items: InventoryItem[];
  currentGroupId: string | null;
  currentGroup: InventoryItem | undefined;
  breadcrumbs: InventoryItem[];
  groups: GroupItem[];
  hosts: HostItem[];
  hasAnyChildren: boolean;
  hasVisibleItems: boolean;
  searchQuery: string;
  searchActive: boolean;
  searchInputRef: RefObject<HTMLInputElement | null>;
  layout: InventoryLayout;
  sortDir: InventorySort;
  draggingIds: readonly string[];
  draggingItem: InventoryItem | null;
  dragCount: number;
  dropTarget: DropTarget | null;
  dragPointer: DragPointer | null;
  dragArmed: boolean;
  selectedIds: readonly string[];
  canPaste: boolean;
  onSearchChange: (value: string) => void;
  onSetLayout: (layout: InventoryLayout) => void;
  onToggleSort: () => void;
  onOpenImport: () => void;
  onExport: () => void;
  onCreateGroup: () => void;
  onCreateHost: () => void;
  onGoToRoot: () => void;
  onGoToGroup: (id: string) => void;
  onOpenGroup: (id: string) => void;
  onRenameGroup: (group: GroupItem) => void;
  onConnectHost: (host: HostItem) => void;
  onOpenSftpHost: (host: HostItem) => void;
  onDuplicateHost: (host: HostItem) => void;
  onEditHost: (host: HostItem) => void;
  onExportItem: (item: InventoryItem) => void;
  onDeleteItem: (item: InventoryItem) => void;
  onSelectClick: (e: ReactMouseEvent, itemId: string) => void;
  onClearSelection: () => void;
  onBeginDrag: (e: ReactPointerEvent, itemId: string) => void;
  onCut: (id: string) => void;
  onPasteIntoCurrent: () => void;
  onPasteIntoGroup: (groupId: string) => void;
  onMoveTo: (id: string) => void;
};

export function InventoryView({
  items,
  currentGroupId,
  currentGroup,
  breadcrumbs,
  groups,
  hosts,
  hasAnyChildren,
  hasVisibleItems,
  searchQuery,
  searchActive,
  searchInputRef,
  layout,
  sortDir,
  draggingIds,
  draggingItem,
  dragCount,
  dropTarget,
  dragPointer,
  dragArmed,
  selectedIds,
  canPaste,
  onSearchChange,
  onSetLayout,
  onToggleSort,
  onOpenImport,
  onExport,
  onCreateGroup,
  onCreateHost,
  onGoToRoot,
  onGoToGroup,
  onOpenGroup,
  onRenameGroup,
  onConnectHost,
  onOpenSftpHost,
  onDuplicateHost,
  onEditHost,
  onExportItem,
  onDeleteItem,
  onSelectClick,
  onClearSelection,
  onBeginDrag,
  onCut,
  onPasteIntoCurrent,
  onPasteIntoGroup,
  onMoveTo,
}: InventoryViewProps) {
  const selectedSet = new Set(selectedIds);
  const draggingSet = new Set(draggingIds);
  return (
    <section className="mt-4 flex min-h-0 flex-1 flex-col gap-4 motion-safe:animate-panel-rise">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 sm:gap-x-4">
        <div className="min-w-0 flex-1 basis-[min(100%,12rem)]">
          <h1 className="m-0 flex min-w-0 items-center gap-2 font-(family-name:--font-brand) text-[clamp(1.25rem,3.5vw,1.9rem)] leading-tight font-bold tracking-[-0.035em] text-ink">
            {currentGroup ? (
              <>
                <IconFolder
                  className="shrink-0 text-fox"
                  size={26}
                  stroke={1.6}
                  aria-hidden
                />
                <span className="truncate">{currentGroup.name}</span>
              </>
            ) : (
              <>
                <IconFolders
                  className="shrink-0 text-fox"
                  size={26}
                  stroke={1.6}
                  aria-hidden
                />
                <span>Connections</span>
              </>
            )}
          </h1>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-[var(--control-h)] bg-surface/70 backdrop-blur-[var(--blur-sm)] lg:hidden"
                aria-label="More connection actions"
                title="More actions"
              >
                <IconDots {...iconProps} aria-hidden />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-48 p-1.5 text-xs">
              <button
                type="button"
                className="flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2.5 py-1.5 text-left font-medium text-ink transition-colors hover:bg-surface-hover"
                onClick={onCreateGroup}
              >
                <IconFolderPlus size={15} stroke={1.75} className="text-ink-muted" aria-hidden />
                <span>New group</span>
              </button>
              <button
                type="button"
                className="flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2.5 py-1.5 text-left font-medium text-ink transition-colors hover:bg-surface-hover"
                onClick={onOpenImport}
              >
                <IconFileImport size={15} stroke={1.75} className="text-ink-muted" aria-hidden />
                <span>Import</span>
              </button>
              <button
                type="button"
                className="flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2.5 py-1.5 text-left font-medium text-ink transition-colors hover:bg-surface-hover"
                onClick={onExport}
              >
                <IconFileExport size={15} stroke={1.75} className="text-ink-muted" aria-hidden />
                <span>Export</span>
              </button>
            </PopoverContent>
          </Popover>

          <div
            className="hidden items-center gap-1.5 lg:inline-flex"
            role="group"
            aria-label="Transfer"
          >
            <Button
              type="button"
              variant="outline"
              className="h-[var(--control-h)] bg-surface/70 backdrop-blur-[var(--blur-sm)]"
              title={
                currentGroup
                  ? `Import into “${currentGroup.name}”`
                  : "Import into All"
              }
              onClick={onOpenImport}
            >
              <IconFileImport {...iconProps} aria-hidden />
              <span>Import</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-[var(--control-h)] bg-surface/70 backdrop-blur-[var(--blur-sm)]"
              title={
                currentGroup
                  ? `Export “${currentGroup.name}”`
                  : "Export all connections"
              }
              onClick={onExport}
            >
              <IconFileExport {...iconProps} aria-hidden />
              <span>Export</span>
            </Button>
          </div>
          <div
            className="inline-flex items-center gap-1.5 md:[&+&]:ml-0.5 md:[&+&]:border-l md:[&+&]:border-line md:[&+&]:pl-2.5"
            role="group"
            aria-label="Create"
          >
            <Button
              type="button"
              variant="outline"
              className="hidden h-[var(--control-h)] bg-surface backdrop-blur-[var(--blur-sm)] lg:inline-flex"
              onClick={onCreateGroup}
            >
              <IconFolderPlus {...iconProps} aria-hidden />
              <span>New group</span>
            </Button>
            <Button
              type="button"
              className="h-[var(--control-h)]"
              onClick={onCreateHost}
            >
              <IconServerSpark {...iconProps} aria-hidden />
              <span>New host</span>
            </Button>
          </div>
        </div>
      </div>

      {breadcrumbs.length > 0 || dragArmed ? (
        <nav
          className={cn(
            "inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-sm border px-1.5 py-0.5 text-[0.8125rem] backdrop-blur-[var(--blur-sm)] transition-[border-color,background-color,box-shadow] duration-150",
            dragArmed
              ? "border-fox/35 bg-fox/8 shadow-(--shadow-sm)"
              : "border-line/70 bg-surface/60",
          )}
          aria-label="Group path"
        >
          {dragArmed ? (
            <span className="mr-1 px-1 text-[0.68rem] font-semibold tracking-wide text-fox">
              Drop into
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={cn(
              "h-auto rounded-xs px-1.5 py-1 font-semibold shadow-none",
              breadcrumbs.length === 0
                ? "text-fox hover:bg-transparent hover:text-fox"
                : "text-ink-muted hover:bg-foreground/5 hover:text-ink",
              dropTarget?.kind === "crumb" &&
                dropTarget.id === null &&
                dropTarget.valid &&
                "bg-fox/15 text-fox outline outline-dashed outline-fox/50 hover:bg-fox/15 hover:text-fox",
              dropTarget?.kind === "crumb" &&
                dropTarget.id === null &&
                !dropTarget.valid &&
                "bg-destructive/10 text-destructive outline outline-dashed outline-destructive/40",
            )}
            data-fox-drop="root"
            data-fox-drop-kind="crumb"
            onClick={onGoToRoot}
            title={
              dropTarget?.kind === "crumb" &&
              dropTarget.id === null &&
              dropTarget.reason
                ? dropTarget.reason
                : "Drop here to move to All"
            }
          >
            All
          </Button>
          {breadcrumbs.map((crumb, index) => (
            <span key={crumb.id} className="inline-flex items-center gap-0.5">
              <IconChevronRight
                className="shrink-0 text-ink-muted opacity-55"
                size={14}
                stroke={1.75}
                aria-hidden
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(
                  "h-auto rounded-xs px-1.5 py-1 font-semibold shadow-none",
                  index === breadcrumbs.length - 1
                    ? "text-fox hover:bg-transparent hover:text-fox"
                    : "text-ink-muted hover:bg-foreground/5 hover:text-ink",
                  dropTarget?.kind === "crumb" &&
                    dropTarget.id === crumb.id &&
                    dropTarget.valid &&
                    "bg-fox/15 text-fox outline outline-dashed outline-fox/50 hover:bg-fox/15 hover:text-fox",
                  dropTarget?.kind === "crumb" &&
                    dropTarget.id === crumb.id &&
                    !dropTarget.valid &&
                    "bg-destructive/10 text-destructive outline outline-dashed outline-destructive/40",
                )}
                data-fox-drop={crumb.id}
                data-fox-drop-kind="crumb"
                onClick={() => onGoToGroup(crumb.id)}
                title={
                  dropTarget?.kind === "crumb" &&
                  dropTarget.id === crumb.id &&
                  dropTarget.reason
                    ? dropTarget.reason
                    : `Drop here to move into “${crumb.name}”`
                }
              >
                {crumb.name}
              </Button>
            </span>
          ))}
        </nav>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <label
          className="flex h-[var(--control-h)] min-w-[8rem] flex-1 items-center gap-2 rounded-sm border border-line bg-[var(--field-bg)] px-2.5 focus-within:border-fox/45 focus-within:ring-[3px] focus-within:ring-[var(--ring)]"
          htmlFor="inventory-search"
        >
          <IconSearch
            size={16}
            stroke={1.75}
            aria-hidden
            className="shrink-0 text-ink-muted"
          />
          <Input
            ref={searchInputRef}
            id="inventory-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                if (searchQuery) onSearchChange("");
                else e.currentTarget.blur();
              }
            }}
            placeholder="Search groups and hosts…"
            autoComplete="off"
            className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 py-0 shadow-none focus-visible:border-0 focus-visible:ring-0"
          />
          {!searchQuery ? (
            <kbd
              className="pointer-events-none hidden shrink-0 rounded-[0.35rem] border border-line bg-background/80 px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold tracking-wide text-foreground/75 sm:inline"
              aria-hidden
            >
              {typeof navigator !== "undefined" &&
              /mac|iphone|ipad|ipod/i.test(navigator.platform)
                ? "⌘F"
                : "Ctrl F"}
            </kbd>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className="size-7 shrink-0 text-ink-muted"
              aria-label="Clear search"
              onClick={() => onSearchChange("")}
            >
              <IconX size={14} stroke={2} aria-hidden />
            </Button>
          )}
        </label>

        <div
          className="inline-flex h-[var(--control-h)] items-center gap-0.5 rounded-sm border border-line bg-surface p-0.5"
          role="group"
          aria-label="Sort and layout"
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-full gap-1 px-2.5"
            onClick={onToggleSort}
            title={
              sortDir === "asc"
                ? "Sorted A–Z. Click for Z–A"
                : "Sorted Z–A. Click for A–Z"
            }
            aria-label={sortDir === "asc" ? "Sort A to Z" : "Sort Z to A"}
          >
            {sortDir === "asc" ? (
              <IconSortAscendingLetters size={16} stroke={1.75} aria-hidden />
            ) : (
              <IconSortDescendingLetters size={16} stroke={1.75} aria-hidden />
            )}
            <span>{sortDir === "asc" ? "A–Z" : "Z–A"}</span>
          </Button>
          <span className="mx-0.5 h-4 w-px bg-line" aria-hidden />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn(
              "size-[calc(var(--control-h)-0.25rem)]",
              layout === "list" && "bg-fox/12 text-fox",
            )}
            aria-pressed={layout === "list"}
            title="List view"
            aria-label="List view"
            onClick={() => onSetLayout("list")}
          >
            <IconLayoutList size={16} stroke={1.75} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn(
              "size-[calc(var(--control-h)-0.25rem)]",
              layout === "grid" && "bg-fox/12 text-fox",
            )}
            aria-pressed={layout === "grid"}
            title="Grid view"
            aria-label="Grid view"
            onClick={() => onSetLayout("grid")}
          >
            <IconLayoutGrid size={16} stroke={1.75} aria-hidden />
          </Button>
        </div>
      </div>

      <ContextMenu>
      <ContextMenuTrigger asChild>
      <div
        key={currentGroupId ?? "root"}
        data-fox-inventory-scroll=""
        data-fox-drop={currentGroupId ?? "root"}
        data-fox-drop-kind="crumb"
        className={cn(
          "min-h-0 flex-1 overflow-auto p-0.5 [scrollbar-width:thin] motion-safe:animate-settings-panel-in",
          !hasAnyChildren || !hasVisibleItems
            ? "flex flex-col"
            : layout === "grid"
              ? "grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2 content-start"
              : "flex flex-col gap-1",
          dragArmed && "select-none",
          dragArmed &&
            dropTarget?.kind === "crumb" &&
            dropTarget.id === currentGroupId &&
            dropTarget.valid &&
            "outline outline-dashed outline-fox/35 outline-offset-[-2px]",
          dragArmed &&
            dropTarget?.kind === "crumb" &&
            dropTarget.id === currentGroupId &&
            !dropTarget.valid &&
            "outline outline-dashed outline-destructive/30 outline-offset-[-2px]",
        )}
        role="list"
        title={
          dragArmed &&
          dropTarget?.kind === "crumb" &&
          dropTarget.id === currentGroupId &&
          dropTarget.reason
            ? dropTarget.reason
            : undefined
        }
        onClick={(e) => {
          if (e.target === e.currentTarget) onClearSelection();
        }}
      >
        {!hasAnyChildren ? (
          <div className="flex min-h-full flex-1 flex-col items-center justify-center gap-2 px-4 py-12 text-center">
            <span
              className="grid size-12 place-items-center rounded-full bg-fox/10 text-fox"
              aria-hidden
            >
              <IconFolders size={24} stroke={1.75} />
            </span>
            <p className="m-0 text-base font-bold text-ink">No connections yet</p>
            <p className="m-0 text-xs text-ink-muted">
              Add a new group or host to get started.
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-[var(--control-h)] bg-surface backdrop-blur-[var(--blur-sm)]"
                onClick={onCreateGroup}
              >
                <IconFolderPlus {...iconProps} aria-hidden />
                <span>New group</span>
              </Button>
              <Button
                type="button"
                className="h-[var(--control-h)]"
                onClick={onCreateHost}
              >
                <IconServerSpark {...iconProps} aria-hidden />
                <span>New host</span>
              </Button>
            </div>
          </div>
        ) : !hasVisibleItems ? (
          <div className="flex min-h-full flex-1 flex-col items-center justify-center gap-2 px-4 py-12 text-center">
            <span
              className="grid size-12 place-items-center rounded-full bg-fox/10 text-fox"
              aria-hidden
            >
              <IconSearch size={24} stroke={1.75} />
            </span>
            <p className="m-0 text-base font-bold text-ink">No matches</p>
            <p className="m-0 text-xs text-ink-muted">
              Try a different search for “{searchQuery.trim()}”.
            </p>
          </div>
        ) : null}

        {groups.map((group) => {
          const children = items.filter((item) => item.parentId === group.id);
          const hostCount = children.filter((item) => item.kind === "host").length;
          const folderCount = children.length - hostCount;
          const parts: string[] = [];
          if (hostCount > 0) parts.push(`${hostCount} host${hostCount === 1 ? "" : "s"}`);
          if (folderCount > 0) parts.push(`${folderCount} folder${folderCount === 1 ? "" : "s"}`);
          const countLabel = parts.length > 0 ? parts.join(" · ") : "Empty";
          const loc = searchActive
            ? relativeLocationLabel(items, group, currentGroupId)
            : null;
          const subtitle = loc ? `${loc} · ${countLabel}` : countLabel;

          return (
            <GroupCard
              key={group.id}
              group={group}
              layout={layout}
              location={subtitle}
              isDragging={draggingSet.has(group.id)}
              isSelected={selectedSet.has(group.id)}
              isDropTarget={
                dropTarget?.kind === "group" && dropTarget.id === group.id
              }
              dropInvalid={
                dropTarget?.kind === "group" &&
                dropTarget.id === group.id &&
                !dropTarget.valid
              }
              dropReason={
                dropTarget?.kind === "group" && dropTarget.id === group.id
                  ? dropTarget.reason
                  : undefined
              }
              canPaste={canPaste}
              onOpen={onOpenGroup}
              onRename={onRenameGroup}
              onExport={onExportItem}
              onDelete={onDeleteItem}
              onSelectClick={onSelectClick}
              onBeginDrag={onBeginDrag}
              onCut={onCut}
              onPasteInto={onPasteIntoGroup}
              onMoveTo={onMoveTo}
            />
          );
        })}

        {hosts.map((host) => (
          <HostCard
            key={host.id}
            host={host}
            layout={layout}
            location={
              searchActive
                ? relativeLocationLabel(items, host, currentGroupId)
                : null
            }
            isDragging={draggingSet.has(host.id)}
            isSelected={selectedSet.has(host.id)}
            onConnect={onConnectHost}
            onOpenSftp={onOpenSftpHost}
            onDuplicate={onDuplicateHost}
            onEdit={onEditHost}
            onExport={onExportItem}
            onDelete={onDeleteItem}
            onSelectClick={onSelectClick}
            onBeginDrag={onBeginDrag}
            onCut={onCut}
            onMoveTo={onMoveTo}
          />
        ))}
      </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem disabled={!canPaste} onSelect={onPasteIntoCurrent}>
          <IconFolders size={15} stroke={1.75} aria-hidden />
          Paste here
        </ContextMenuItem>
      </ContextMenuContent>
      </ContextMenu>

      {dragArmed && draggingItem && dragPointer ? (
        <InventoryDragPreview
          item={draggingItem}
          pointer={dragPointer}
          dropValid={dropTarget ? dropTarget.valid : null}
          count={dragCount}
        />
      ) : null}
    </section>
  );
}
