import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import dynamic from "next/dynamic";
import { IconCheck, IconFolder, IconFolderPlus, IconTrash, IconX } from "@tabler/icons-react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { Atmosphere } from "@/components/atmosphere";
import { CommandPalette } from "@/components/command-palette";
import { DashboardHeader, type DashboardView } from "@/components/dashboard/_components/dashboard-header";
import { InventoryView } from "@/components/dashboard/_components/inventory-view";
import { SessionTabsBar } from "@/components/dashboard/_components/session-tabs-bar";
import {
  toastMovedWithUndo,
  useInventoryDrag,
} from "@/components/dashboard/use-inventory-drag";
import { useSessionTabs } from "@/components/dashboard/use-session-tabs";
import { UpdateAvailableDialog } from "@/components/update-available-dialog";
import { useLockGuards } from "@/hooks/useLockGuards";
import type { Theme } from "@/hooks/useTheme";
import { ConfirmDeleteDialog } from "@/inventory/confirm-delete-dialog";
import { HostDialog } from "@/inventory/host-dialog";
import { ImportDialog } from "@/inventory/import-dialog";
import { MoveToDialog } from "@/inventory/move-to-dialog";
import { NameDialog } from "@/inventory/name-dialog";
import {
  buildExportPayload,
  buildItemExportPayload,
  exportFilename,
  mergeImportedItems,
  readExportPath,
  revealInFolderLabel,
  shortPathForDisplay,
  writeExportFile,
  type FoxinalExport,
} from "@/inventory/transfer";
import type {
  DetectedCloudBadge,
  DetectedOsBadge,
} from "@/inventory/badges";
import {
  findItem,
  isDescendantOf,
  matchesInventorySearch,
  selectionMoveRoots,
  type GroupItem,
  type HostInput,
  type HostItem,
  type InventoryItem,
} from "@/inventory/types";
import { useInventory, type SaveResult } from "@/inventory/useInventory";
import {
  loadInventoryLayout,
  loadInventorySort,
  saveInventoryLayout,
  saveInventorySort,
  type InventoryLayout,
  type InventorySort,
} from "@/inventory/viewPrefs";
import { collectLeaves } from "@/lib/sessions";
import { isApplePlatform, matchTerminalShortcut } from "@/lib/shortcuts";
import { toast } from "@/lib/toast";
import { checkForUpdates, openReleasePage, skipVersion, type LatestRelease } from "@/lib/updates";
import { APP_VERSION } from "@/lib/version";
import { cn } from "@/lib/utils";
import type { SecurityPrefs } from "@/security/prefs";
import { loadTerminalPrefs, saveTerminalPrefs, type TerminalPrefs } from "@/settings/terminalPrefs";

const SettingsDialog = dynamic(
  () => import("@/settings/settings-dialog").then((m) => m.SettingsDialog),
  { ssr: false },
);

const SftpView = dynamic(
  () => import("@/sftp/sftp-view").then((m) => m.SftpView),
  { ssr: false },
);

type DashboardProps = {
  vaultKey: CryptoKey | null;
  initialItems: InventoryItem[];
  securityEnabled: boolean;
  securityPrefs: SecurityPrefs;
  onLock: () => void;
  onSecurityChange: () => void;
  onVaultKeyChange: (key: CryptoKey | null) => void;
  onSecurityPrefsChange: (prefs: SecurityPrefs) => void;
  theme: string;
  themeLabel: string;
  onCycleTheme: () => void;
  onSelectTheme?: (theme: Theme) => void;
};

function unwrapSave(
  result: SaveResult | boolean,
  fallback: string,
): { ok: true } | { ok: false; error: string } {
  if (result === true) return { ok: true };
  if (result === false) return { ok: false, error: fallback };
  return result;
}

export function Dashboard({
  vaultKey,
  initialItems,
  securityEnabled,
  securityPrefs,
  onLock,
  onSecurityChange,
  onVaultKeyChange,
  onSecurityPrefsChange,
  theme,
  themeLabel,
  onCycleTheme,
  onSelectTheme,
}: DashboardProps) {
  const [view, setView] = useState<DashboardView>("dashboard");
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [createHostOpen, setCreateHostOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [duplicateHostInput, setDuplicateHostInput] = useState<HostInput | null>(null);
  const [renameGroupTarget, setRenameGroupTarget] = useState<GroupItem | null>(null);
  const [editHostTarget, setEditHostTarget] = useState<HostItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sftpDialogOpen, setSftpDialogOpen] = useState(false);
  const [updatePrompt, setUpdatePrompt] = useState<LatestRelease | null>(null);
  const [sftpMounted, setSftpMounted] = useState(false);
  const [pendingSftpHost, setPendingSftpHost] = useState<{
    host: HostItem;
    nonce: number;
  } | null>(null);
  const [terminalPrefs, setTerminalPrefs] = useState<TerminalPrefs>(() => loadTerminalPrefs());
  const [layout, setLayout] = useState<InventoryLayout>(() => loadInventoryLayout());
  const [sortDir, setSortDir] = useState<InventorySort>(() => loadInventorySort());
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboardIds, setClipboardIds] = useState<string[] | null>(null);
  const [moveToIds, setMoveToIds] = useState<string[] | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const selectionAnchorRef = useRef<string | null>(null);

  const {
    items,
    currentGroupId,
    currentGroup,
    currentChildren,
    breadcrumbs,
    createGroup,
    createHost,
    renameGroup,
    updateHost,
    buildDuplicateHostInput,
    deleteGroup,
    deleteHost,
    moveItems,
    replaceItems,
    openGroup,
    goToRoot,
    goToGroup,
  } = useInventory(vaultKey, initialItems);

  const activateSessionView = useCallback(() => setView("session"), []);
  const returnToDashboard = useCallback(() => setView("dashboard"), []);

  useEffect(() => {
    const onBadgesDetected = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          hostId?: string;
          os?: DetectedOsBadge | null;
          cloud?: DetectedCloudBadge | null;
        }>
      ).detail;
      if (!detail?.hostId) return;
      const target = items.find(
        (item): item is HostItem =>
          item.kind === "host" && item.id === detail.hostId,
      );
      if (!target) return;
      const nextOs = detail.os ?? target.detectedOs;
      const nextCloud = detail.cloud ?? target.detectedCloud;
      if (nextOs === target.detectedOs && nextCloud === target.detectedCloud) {
        return;
      }
      void updateHost(target.id, {
        ...target,
        detectedOs: nextOs,
        detectedCloud: nextCloud,
      });
    };

    window.addEventListener("foxinal:host-badges-detected", onBadgesDetected);
    return () =>
      window.removeEventListener(
        "foxinal:host-badges-detected",
        onBadgesDetected,
      );
  }, [items, updateHost]);

  const {
    tabs,
    activeTabId,
    activeTab,
    detachedTabIds,
    openLocalTerminal,
    connectToHost,
    selectTab,
    closeTab,
    handleDetachTab,
    handleReattachTab,
    handleFocusDetachedTab,
    handleSplitPane,
    handleClosePane,
    handleUpdateSplitRatio,
    handleSetActivePane,
  } = useSessionTabs(activateSessionView, returnToDashboard);

  const {
    draggingIds,
    draggingItem,
    dragCount,
    dropTarget,
    dragPointer,
    dragArmed,
    beginPointerDrag,
  } = useInventoryDrag({
    items,
    moveItems,
    openGroup,
    selectedIds,
    onDragArmed: (ids) => {
      setSelectedIds(ids);
      selectionAnchorRef.current = ids[0] ?? null;
    },
  });

  useEffect(() => {
    setSelectedIds([]);
    selectionAnchorRef.current = null;
  }, [currentGroupId]);

  // Global keyboard shortcuts (Cmd+K palette, Cmd+, settings, Cmd+L lock, Cmd+T new local tab)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;

      if (key === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }
      if (key === ",") {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }
      if (key === "l" && securityEnabled) {
        e.preventDefault();
        onLock();
        return;
      }
      if (key === "t" && !commandPaletteOpen && !settingsOpen) {
        e.preventDefault();
        openLocalTerminal();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [securityEnabled, onLock, commandPaletteOpen, settingsOpen, openLocalTerminal]);

  // Cross-platform tab & split-pane shortcuts (Cmd+1..9/W/[/]/Opt+Arrows on macOS, Alt+1..9/Ctrl+Shift+W/Ctrl+PgUp/PgDn on Linux/Win)
  useEffect(() => {
    const isMac = isApplePlatform();
    const onShortcutKeyDown = (e: KeyboardEvent) => {
      if (commandPaletteOpen || settingsOpen) return;
      const action = matchTerminalShortcut(e, isMac);
      if (!action) return;

      const visibleTabs = tabs.filter((t) => !detachedTabIds.has(t.id));
      if (visibleTabs.length === 0) return;

      e.preventDefault();

      if (action.type === "tab-index") {
        const target = visibleTabs[action.index];
        if (target) selectTab(target.id);
        return;
      }

      if (action.type === "tab-prev" || action.type === "tab-next") {
        const currentIdx = activeTab
          ? visibleTabs.findIndex((t) => t.id === activeTab.id)
          : -1;
        const baseIdx = currentIdx >= 0 ? currentIdx : 0;
        const delta = action.type === "tab-next" ? 1 : -1;
        const nextIdx =
          (baseIdx + delta + visibleTabs.length) % visibleTabs.length;
        const target = visibleTabs[nextIdx];
        if (target) selectTab(target.id);
        return;
      }

      if (view !== "session" || !activeTab) return;

      if (action.type === "close-pane") {
        const leaves = activeTab.layout
          ? collectLeaves(activeTab.layout)
          : [];
        if (leaves.length > 1 && activeTab.activePaneId) {
          handleClosePane(activeTab.id, activeTab.activePaneId);
        } else {
          closeTab(activeTab.id);
        }
        return;
      }

      if (action.type === "pane-prev" || action.type === "pane-next") {
        const leaves = activeTab.layout
          ? collectLeaves(activeTab.layout)
          : [];
        if (leaves.length <= 1) return;
        const curIdx = leaves.findIndex((l) => l.id === activeTab.activePaneId);
        const base = curIdx >= 0 ? curIdx : 0;
        const delta = action.type === "pane-next" ? 1 : -1;
        const targetLeaf =
          leaves[(base + delta + leaves.length) % leaves.length];
        if (targetLeaf) handleSetActivePane(activeTab.id, targetLeaf.id);
      }
    };

    window.addEventListener("keydown", onShortcutKeyDown, true);
    return () => window.removeEventListener("keydown", onShortcutKeyDown, true);
  }, [
    tabs,
    detachedTabIds,
    activeTab,
    view,
    commandPaletteOpen,
    settingsOpen,
    selectTab,
    handleClosePane,
    closeTab,
    handleSetActivePane,
  ]);

  const parentLabel = currentGroup?.name ?? "All connections";
  const searchActive = searchQuery.trim().length > 0;

  const dialogOpen =
    settingsOpen ||
    createGroupOpen ||
    createHostOpen ||
    importOpen ||
    duplicateHostInput !== null ||
    renameGroupTarget !== null ||
    editHostTarget !== null ||
    deleteTarget !== null ||
    updatePrompt !== null ||
    sftpDialogOpen ||
    moveToIds !== null;

  useLockGuards({
    enabled: securityEnabled,
    suspended: dialogOpen,
    prefs: securityPrefs,
    onLock,
  });

  useEffect(() => {
    if (view === "sftp") setSftpMounted(true);
  }, [view]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (dialogOpen || view !== "dashboard") return;
      const key = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey || e.shiftKey || key !== "f") return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable) &&
        target !== searchInputRef.current
      ) {
        return;
      }

      e.preventDefault();
      const input = searchInputRef.current;
      if (!input) return;
      input.focus();
      input.select();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialogOpen, view]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await checkForUpdates();
      if (cancelled) return;
      if (result.status === "available" && !result.skipped) {
        setUpdatePrompt(result.latest);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const { groups, hosts } = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    const byName = (a: InventoryItem, b: InventoryItem) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) * dir;

    const pool = searchActive
      ? items.filter((item) => isDescendantOf(items, item, currentGroupId))
      : currentChildren;

    return {
      groups: pool
        .filter((item): item is GroupItem => item.kind === "group")
        .filter((item) => matchesInventorySearch(item, searchQuery))
        .sort(byName),
      hosts: pool
        .filter((item): item is HostItem => item.kind === "host")
        .filter((item) => matchesInventorySearch(item, searchQuery))
        .sort(byName),
    };
  }, [items, currentChildren, currentGroupId, searchQuery, searchActive, sortDir]);

  const allSavedHosts = useMemo(
    () => items.filter((item): item is HostItem => item.kind === "host"),
    [items],
  );

  const hasAnyChildren = searchActive
    ? items.some((item) => isDescendantOf(items, item, currentGroupId))
    : currentChildren.length > 0;
  const hasVisibleItems = groups.length > 0 || hosts.length > 0;

  const visibleIds = useMemo(
    () => [...groups.map((g) => g.id), ...hosts.map((h) => h.id)],
    [groups, hosts],
  );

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

      setSelectedIds([itemId]);
      selectionAnchorRef.current = itemId;
    },
    [visibleIds],
  );

  const resolveCutIds = useCallback(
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
      const ids = resolveCutIds(id);
      setClipboardIds(ids);
      setSelectedIds(ids);
      selectionAnchorRef.current = ids[0] ?? null;
      toast.message(
        ids.length === 1
          ? `Cut “${findItem(items, ids[0])?.name ?? "item"}”.`
          : `Cut ${ids.length} items.`,
        "Paste into a folder or press ⌘V / Ctrl+V.",
      );
    },
    [items, resolveCutIds],
  );

  const handlePasteInto = useCallback(
    (parentId: string | null) => {
      if (!clipboardIds || clipboardIds.length === 0) {
        toast.error("Nothing to paste.");
        return;
      }
      const result = moveItems(clipboardIds, parentId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const dest =
        parentId === null
          ? "All"
          : (findItem(items, parentId)?.name ?? "group");
      const count = result.undos.length;
      const primary = findItem(items, result.undos[0]?.id ?? "");
      const message =
        count === 1 && primary
          ? `Moved “${primary.name}” into ${dest}.`
          : `Moved ${count} items into ${dest}.`;
      toastMovedWithUndo(message, result.undos, moveItems);
      setClipboardIds(null);
      setSelectedIds([]);
      selectionAnchorRef.current = null;
    },
    [clipboardIds, items, moveItems],
  );

  const handleMoveTo = useCallback(
    (id: string) => {
      setMoveToIds(resolveCutIds(id));
    },
    [resolveCutIds],
  );

  const commitMoveTo = useCallback(
    (parentId: string | null) => {
      if (!moveToIds || moveToIds.length === 0) {
        setMoveToIds(null);
        return;
      }
      const result = moveItems(moveToIds, parentId);
      setMoveToIds(null);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const dest =
        parentId === null
          ? "All"
          : (findItem(items, parentId)?.name ?? "group");
      const count = result.undos.length;
      const primary = findItem(items, result.undos[0]?.id ?? "");
      const message =
        count === 1 && primary
          ? `Moved “${primary.name}” into ${dest}.`
          : `Moved ${count} items into ${dest}.`;
      toastMovedWithUndo(message, result.undos, moveItems);
      setSelectedIds([]);
      selectionAnchorRef.current = null;
    },
    [items, moveItems, moveToIds],
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (dialogOpen || view !== "dashboard") return;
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
          setSelectedIds([]);
          selectionAnchorRef.current = null;
        }
        return;
      }

      if (!mod || e.altKey) return;

      if (key === "a" && !e.shiftKey) {
        e.preventDefault();
        setSelectedIds(visibleIds);
        selectionAnchorRef.current = visibleIds[0] ?? null;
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
    clipboardIds,
    currentGroupId,
    dialogOpen,
    handleCut,
    handlePasteInto,
    selectedIds,
    view,
    visibleIds,
  ]);

  function setInventoryLayout(next: InventoryLayout) {
    setLayout(next);
    saveInventoryLayout(next);
  }

  function toggleSortDir() {
    setSortDir((prev) => {
      const next = prev === "asc" ? "desc" : "asc";
      saveInventorySort(next);
      return next;
    });
  }

  function handleTerminalPrefsChange(prefs: TerminalPrefs) {
    setTerminalPrefs(prefs);
    saveTerminalPrefs(prefs);
  }

  async function saveExportPayload(
    payload: FoxinalExport,
    filename: string,
    message: string,
  ) {
    try {
      const path = await writeExportFile(payload, filename);
      toast.success(message, {
        description: (
          <button
            type="button"
            className="m-0 block w-full min-w-0 max-w-full cursor-pointer overflow-hidden border-0 bg-transparent p-0 text-left text-[0.8rem] font-medium text-fox break-all underline-offset-2 hover:underline"
            title={path}
            onClick={() => {
              void revealItemInDir(path).catch(() => {
                toast.error("Could not open the export location.");
              });
            }}
          >
            {shortPathForDisplay(path)}
          </button>
        ),
        action: {
          label: revealInFolderLabel(),
          onClick: () => {
            void revealItemInDir(path).catch(() => {
              toast.error("Could not open the export location.");
            });
          },
        },
      });
    } catch (err) {
      const msg =
        typeof err === "string" && err.trim()
          ? err
          : err instanceof Error
            ? err.message
            : "Could not export.";
      toast.error(msg);
    }
  }

  async function handleExport() {
    const payload = buildExportPayload(items, currentGroupId);
    if (payload.items.length === 0) {
      toast.warning(
        currentGroup
          ? `“${currentGroup.name}” has nothing to export yet.`
          : "Nothing to export yet.",
      );
      return;
    }

    const filename = exportFilename(currentGroupId, currentGroup?.name);
    const message = currentGroup
      ? `Exported ${payload.items.length} item${payload.items.length === 1 ? "" : "s"} from “${currentGroup.name}”.`
      : `Exported ${payload.items.length} item${payload.items.length === 1 ? "" : "s"}.`;
    await saveExportPayload(payload, filename, message);
  }

  async function handleExportItem(item: InventoryItem) {
    const payload = buildItemExportPayload(items, item.id);
    if (payload.items.length === 0) return;

    const filename = exportFilename(item.id, item.name);
    const message =
      item.kind === "host"
        ? `Exported host “${item.name}”.`
        : `Exported “${item.name}” (${payload.items.length} item${payload.items.length === 1 ? "" : "s"}).`;
    await saveExportPayload(payload, filename, message);
  }

  async function handleImportFile(path: string) {
    setImportBusy(true);
    try {
      const parsed = await readExportPath(path);
      if (!parsed.ok || !parsed.items) {
        toast.error(!parsed.ok ? parsed.error : "Invalid export file.");
        return;
      }

      const merged = mergeImportedItems(items, parsed.items, currentGroupId);
      if (!merged.ok || !merged.items) {
        toast.error(!merged.ok ? merged.error : "Could not import items.");
        return;
      }

      replaceItems(merged.items);
      setImportOpen(false);
      toast.success(
        currentGroup
          ? `Imported ${merged.count} item${merged.count === 1 ? "" : "s"} into “${currentGroup.name}”.`
          : `Imported ${merged.count} item${merged.count === 1 ? "" : "s"}.`,
      );
    } finally {
      setImportBusy(false);
    }
  }

  return (
    <div className="relative isolate flex h-full max-h-dvh flex-col overflow-hidden">
      <Atmosphere variant="absolute" />

      <DashboardHeader
        view={view}
        activeTab={activeTab}
        theme={theme}
        themeLabel={themeLabel}
        securityEnabled={securityEnabled}
        onSelectView={setView}
        onOpenLocalTerminal={openLocalTerminal}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onCycleTheme={onCycleTheme}
        onSelectTheme={onSelectTheme}
        onLock={onLock}
      />

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-[clamp(1rem,3vw,2rem)] pb-[clamp(1rem,2.5vw,1.75rem)] pt-4">
        <SessionTabsBar
          tabs={tabs}
          activeTab={activeTab}
          sessionViewActive={view === "session"}
          detachedTabIds={detachedTabIds}
          allSavedHosts={allSavedHosts}
          terminalPrefs={terminalPrefs}
          appTheme={theme}
          onSelectTab={selectTab}
          onCloseTab={closeTab}
          onOpenLocalTerminal={openLocalTerminal}
          onConnectHost={connectToHost}
          onDetachTab={handleDetachTab}
          onReattachTab={handleReattachTab}
          onFocusDetachedTab={handleFocusDetachedTab}
          onSplitPane={handleSplitPane}
          onClosePane={handleClosePane}
          onSetActivePane={handleSetActivePane}
          onUpdateSplitRatio={handleUpdateSplitRatio}
        />

        {view === "dashboard" ? (
          <InventoryView
            items={items}
            currentGroupId={currentGroupId}
            currentGroup={currentGroup}
            breadcrumbs={breadcrumbs}
            groups={groups}
            hosts={hosts}
            hasAnyChildren={hasAnyChildren}
            hasVisibleItems={hasVisibleItems}
            searchQuery={searchQuery}
            searchActive={searchActive}
            searchInputRef={searchInputRef}
            layout={layout}
            sortDir={sortDir}
            draggingIds={draggingIds}
            draggingItem={draggingItem}
            dragCount={dragCount}
            dropTarget={dropTarget}
            dragPointer={dragPointer}
            dragArmed={dragArmed}
            selectedIds={selectedIds}
            canPaste={Boolean(clipboardIds?.length)}
            onSearchChange={setSearchQuery}
            onSetLayout={setInventoryLayout}
            onToggleSort={toggleSortDir}
            onOpenImport={() => setImportOpen(true)}
            onExport={() => void handleExport()}
            onCreateGroup={() => setCreateGroupOpen(true)}
            onCreateHost={() => setCreateHostOpen(true)}
            onGoToRoot={goToRoot}
            onGoToGroup={goToGroup}
            onOpenGroup={openGroup}
            onRenameGroup={setRenameGroupTarget}
            onConnectHost={connectToHost}
            onOpenSftpHost={(host) => {
              setSftpMounted(true);
              setView("sftp");
              setPendingSftpHost({ host, nonce: Date.now() });
            }}
            onDuplicateHost={(host) => setDuplicateHostInput(buildDuplicateHostInput(host))}
            onEditHost={setEditHostTarget}
            onExportItem={(item) => void handleExportItem(item)}
            onDeleteItem={setDeleteTarget}
            onSelectClick={handleSelectClick}
            onClearSelection={() => {
              setSelectedIds([]);
              selectionAnchorRef.current = null;
            }}
            onBeginDrag={beginPointerDrag}
            onCut={handleCut}
            onPasteIntoCurrent={() => handlePasteInto(currentGroupId)}
            onPasteIntoGroup={(groupId) => handlePasteInto(groupId)}
            onMoveTo={handleMoveTo}
          />
        ) : null}

        {sftpMounted ? (
          <div
            className={cn("mt-5 flex min-h-0 flex-col", view === "sftp" ? "flex-1" : "hidden")}
            hidden={view !== "sftp"}
            aria-hidden={view !== "sftp"}
            inert={view !== "sftp" ? true : undefined}
          >
            <SftpView
              items={items}
              appTheme={theme}
              pendingSftpHost={pendingSftpHost}
              onBlockingDialogChange={setSftpDialogOpen}
            />
          </div>
        ) : null}
      </div>

      <NameDialog
        open={createGroupOpen}
        title="New group"
        lede={`Inside ${parentLabel}`}
        submitLabel="Create"
        placeholder="e.g. Production"
        emptyError="Enter a group name."
        saveError="Could not create group."
        onClose={() => setCreateGroupOpen(false)}
        onSubmitName={(name) => unwrapSave(createGroup(name), "Could not create group.")}
        icon={<IconFolderPlus size={22} stroke={1.75} aria-hidden />}
        submitIcon={<IconCheck size={16} stroke={1.75} aria-hidden />}
        cancelIcon={<IconX size={16} stroke={1.75} aria-hidden />}
      />

      <ImportDialog
        open={importOpen}
        destinationLabel={parentLabel}
        busy={importBusy}
        onClose={() => {
          if (!importBusy) setImportOpen(false);
        }}
        onImport={handleImportFile}
      />

      <NameDialog
        open={renameGroupTarget !== null}
        title="Rename group"
        lede={`Rename “${renameGroupTarget?.name ?? ""}”`}
        submitLabel="Save"
        placeholder="Group name"
        emptyError="Enter a group name."
        saveError="Could not save."
        initialName={renameGroupTarget?.name ?? ""}
        onClose={() => setRenameGroupTarget(null)}
        onSubmitName={(name) =>
          renameGroupTarget
            ? unwrapSave(renameGroup(renameGroupTarget.id, name), "Could not save.")
            : { ok: false, error: "Could not save." }
        }
        icon={<IconFolder size={22} stroke={1.75} aria-hidden />}
        submitIcon={<IconCheck size={16} stroke={1.75} aria-hidden />}
        cancelIcon={<IconX size={16} stroke={1.75} aria-hidden />}
      />

      <HostDialog
        open={createHostOpen}
        mode="create"
        parentLabel={parentLabel}
        onClose={() => setCreateHostOpen(false)}
        onSubmit={(input) => unwrapSave(createHost(input), "Could not save host.")}
      />

      <HostDialog
        open={duplicateHostInput !== null}
        mode="duplicate"
        parentLabel={parentLabel}
        initialValues={duplicateHostInput}
        onClose={() => setDuplicateHostInput(null)}
        onSubmit={(input) => unwrapSave(createHost(input), "Could not duplicate host.")}
      />

      <HostDialog
        open={editHostTarget !== null}
        mode="edit"
        parentLabel={parentLabel}
        initialHost={editHostTarget}
        onClose={() => setEditHostTarget(null)}
        onSubmit={(input) =>
          editHostTarget
            ? unwrapSave(updateHost(editHostTarget.id, input), "Could not save host.")
            : { ok: false, error: "Could not save host." }
        }
      />

      <MoveToDialog
        open={moveToIds !== null}
        items={items}
        movingIds={moveToIds ?? []}
        onClose={() => setMoveToIds(null)}
        onMove={commitMoveTo}
      />

      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        title={deleteTarget?.kind === "host" ? "Delete host" : "Delete group"}
        message={
          deleteTarget?.kind === "host"
            ? `Delete “${deleteTarget.name}”? This cannot be undone.`
            : `Delete “${deleteTarget?.name ?? ""}” and everything inside it? This cannot be undone.`
        }
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          if (deleteTarget.kind === "host") deleteHost(deleteTarget.id);
          else deleteGroup(deleteTarget.id);
          setDeleteTarget(null);
        }}
        icon={<IconTrash size={22} stroke={1.75} aria-hidden />}
        confirmIcon={<IconTrash size={16} stroke={1.75} aria-hidden />}
        cancelIcon={<IconX size={16} stroke={1.75} aria-hidden />}
      />

      {settingsOpen ? (
        <SettingsDialog
          open={settingsOpen}
          appTheme={theme}
          terminalPrefs={terminalPrefs}
          inventoryItems={items}
          securityEnabled={securityEnabled}
          securityPrefs={securityPrefs}
          onChangeTerminalPrefs={handleTerminalPrefsChange}
          onSecurityChange={onSecurityChange}
          onVaultKeyChange={onVaultKeyChange}
          onSecurityPrefsChange={onSecurityPrefsChange}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      <UpdateAvailableDialog
        open={updatePrompt !== null}
        currentVersion={APP_VERSION}
        latest={updatePrompt}
        onLater={() => setUpdatePrompt(null)}
        onSkip={() => {
          if (updatePrompt) skipVersion(updatePrompt.version);
          setUpdatePrompt(null);
        }}
        onOpenRelease={() => {
          if (!updatePrompt) return;
          void openReleasePage(updatePrompt.htmlUrl).catch(() => {
            toast.error("Could not open the release page.");
          });
        }}
      />

      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        items={items}
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={selectTab}
        onConnectHost={connectToHost}
        onOpenSftpHost={(host) => {
          setSftpMounted(true);
          setView("sftp");
          setPendingSftpHost({ host, nonce: Date.now() });
        }}
        onOpenLocalTerminal={openLocalTerminal}
        onOpenView={(v) => {
          setView(v);
          if (v === "sftp") setSftpMounted(true);
        }}
        onOpenNewHost={() => setCreateHostOpen(true)}
        onOpenNewGroup={() => setCreateGroupOpen(true)}
        onOpenImport={() => setImportOpen(true)}
        onOpenExport={() => void handleExport()}
        onOpenSettings={() => setSettingsOpen(true)}
        onLock={securityEnabled ? onLock : undefined}
        securityEnabled={securityEnabled}
        theme={theme}
        onCycleTheme={onCycleTheme}
      />
    </div>
  );
}
