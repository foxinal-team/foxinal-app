import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { IconChevronRight, IconGripVertical } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import type { InventoryLayout } from "@/inventory/viewPrefs";
import { cn } from "@/lib/utils";

export const inventoryActionIcon = { size: 16, stroke: 1.75 } as const;
export const inventoryTypeIcon = { size: 20, stroke: 1.75 } as const;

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

export function InventoryCardShell({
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
      <IconGripVertical {...inventoryActionIcon} aria-hidden />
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
