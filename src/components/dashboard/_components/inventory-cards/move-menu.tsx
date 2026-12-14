import { IconCut, IconFolderShare, IconFolders } from "@tabler/icons-react";
import { ContextMenuItem } from "@/components/ui/context-menu";

type MoveMenuItemsProps = {
  canPaste?: boolean;
  onCut: () => void;
  onMoveTo: () => void;
  onPaste?: () => void;
};

export function MoveMenuItems({
  canPaste = false,
  onCut,
  onMoveTo,
  onPaste,
}: MoveMenuItemsProps) {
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
