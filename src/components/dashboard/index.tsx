import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { IconCheck, IconFolder, IconFolderPlus, IconTrash, IconX } from "@tabler/icons-react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { Atmosphere } from "@/components/atmosphere";
import { CommandPalette } from "@/components/command-palette";
import { DashboardHeader, type DashboardView } from "@/components/dashboard/_components/dashboard-header";
import { InventoryView } from "@/components/dashboard/_components/inventory-view";
import { SessionTabsBar } from "@/components/dashboard/_components/session-tabs-bar";
import { InventoryInteractionProvider } from "@/components/dashboard/inventory-interaction-context";
import { useInventoryDrag } from "@/components/dashboard/use-inventory-drag";
import { useInventorySelection } from "@/components/dashboard/use-inventory-selection";
import { useSessionTabs } from "@/components/dashboard/use-session-tabs";
import { UpdateAvailableDialog } from "@/components/update-available-dialog";
import { useLockGuards } from "@/hooks/useLockGuards";
import type { Theme } from "@/hooks/useTheme";
import { ConfirmDeleteDialog } from "@/inventory/confirm-delete-dialog";
import { HostDialog } from "@/inventory/host-dialog";
import { IdentitiesView } from "@/inventory/identities-view";
import { IdentityDialog } from "@/inventory/identity-dialog";
import { resolveHostForConnect } from "@/inventory/connect";
import { TunnelsView } from "@/tunnels/tunnels-view";
import {
  buildLastSessionSnapshot,
  loadLastSession,
  restoreSessionTabs,
  saveLastSession,
} from "@/lib/last-session";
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
import {
  buildSshImportItems,
  type SshImportCandidate,
} from "@/inventory/ssh-import";
import type {
  DetectedCloudBadge,
  DetectedOsBadge,
} from "@/inventory/badges";
import {
  isDescendantOf,
  matchesInventorySearch,
  type GroupItem,
  type HostInput,
  type HostItem,
  type Identity,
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
import {
  loadConnectionPrefs,
  saveConnectionPrefs,
  type ConnectionPrefs,
} from "@/settings/connectionPrefs";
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
  initialIdentities?: Identity[];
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
  initialIdentities,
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
  const [tunnelsDialogOpen, setTunnelsDialogOpen] = useState(false);
  const [updatePrompt, setUpdatePrompt] = useState<LatestRelease | null>(null);
  const [sftpMounted, setSftpMounted] = useState(false);
  const [pendingSftpHost, setPendingSftpHost] = useState<{
    host: HostItem;
    nonce: number;
  } | null>(null);
  const [pendingSftpRestore, setPendingSftpRestore] = useState<{
    leftHostId: string | null;
    rightHostId: string | null;
    nonce: number;
  } | null>(null);
  const [sftpLeftHostId, setSftpLeftHostId] = useState<string | null>(null);
  const [sftpRightHostId, setSftpRightHostId] = useState<string | null>(null);
  const [activeSftpHost, setActiveSftpHost] = useState<HostItem | null>(null);
  const [identityDialog, setIdentityDialog] = useState<Identity | "new" | null>(null);
  const [deleteIdentity, setDeleteIdentity] = useState<Identity | null>(null);
  const restoredSessionRef = useRef(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [terminalPrefs, setTerminalPrefs] = useState<TerminalPrefs>(() => loadTerminalPrefs());
  const [connectionPrefs, setConnectionPrefs] = useState<ConnectionPrefs>(
    () => loadConnectionPrefs(),
  );
  const [layout, setLayout] = useState<InventoryLayout>(() => loadInventoryLayout());
  const [sortDir, setSortDir] = useState<InventorySort>(() => loadInventorySort());
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const {
    items,
    identities,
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
    replaceIdentities,
    createIdentity,
    updateIdentity,
    deleteIdentity: removeIdentity,
    openGroup,
    goToRoot,
    goToGroup,
  } = useInventory(vaultKey, initialItems, initialIdentities);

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
    restoreTabs,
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

  const connectResolvedHost = useCallback(
    (host: HostItem) => {
      const resolved = resolveHostForConnect(host, items, identities);
      if (!resolved.ok) {
        toast.error(resolved.error);
        return;
      }
      connectToHost(resolved.value.host, resolved.value.jump);
    },
    [connectToHost, identities, items],
  );

  const openSftpResolvedHost = useCallback(
    (host: HostItem) => {
      const resolved = resolveHostForConnect(host, items, identities);
      if (!resolved.ok) {
        toast.error(resolved.error);
        return;
      }
      setSftpMounted(true);
      setView("sftp");
      setPendingSftpHost({ host: resolved.value.host, nonce: Date.now() });
    },
    [identities, items],
  );

  const splitResolvedPane = useCallback(
    (
      tabId: string,
      targetPaneId: string,
      direction: Parameters<typeof handleSplitPane>[2],
      session: Parameters<typeof handleSplitPane>[3],
    ) => {
      if (session.kind !== "ssh") {
        handleSplitPane(tabId, targetPaneId, direction, session);
        return;
      }
      const resolved = resolveHostForConnect(session.host, items, identities);
      if (!resolved.ok) {
        toast.error(resolved.error);
        return;
      }
      handleSplitPane(tabId, targetPaneId, direction, {
        kind: "ssh",
        host: resolved.value.host,
        jump: resolved.value.jump,
      });
    },
    [handleSplitPane, identities, items],
  );

  useEffect(() => {
    if (restoredSessionRef.current) return;
    restoredSessionRef.current = true;
    if (!connectionPrefs.restoreLastSession) {
      setSessionReady(true);
      return;
    }
    const snapshot = loadLastSession();
    if (!snapshot) {
      setSessionReady(true);
      return;
    }
    const restored = restoreSessionTabs(snapshot, items, identities);
    if (restored.tabs.length > 0) {
      restoreTabs(restored.tabs, restored.activeTabId);
    }
    if (snapshot.sftpLeftHostId || snapshot.sftpRightHostId) {
      setSftpMounted(true);
      setPendingSftpRestore({
        leftHostId: snapshot.sftpLeftHostId,
        rightHostId: snapshot.sftpRightHostId,
        nonce: Date.now(),
      });
    }
    if (snapshot.view === "sftp" || snapshot.view === "tunnels" || snapshot.view === "keys") {
      setView(snapshot.view);
    } else if (restored.tabs.length > 0 && snapshot.view === "session") {
      setView("session");
    }
    setSessionReady(true);
  }, [connectionPrefs.restoreLastSession, identities, items, restoreTabs]);

  useEffect(() => {
    if (!sessionReady) return;
    saveLastSession(
      buildLastSessionSnapshot({
        view,
        activeTabId,
        tabs,
        sftpLeftHostId,
        sftpRightHostId,
      }),
    );
  }, [sessionReady, view, activeTabId, tabs, sftpLeftHostId, sftpRightHostId]);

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

  const chromeDialogOpen =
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
    tunnelsDialogOpen ||
    commandPaletteOpen;

  useEffect(() => {
    if (view === "sftp") setSftpMounted(true);
  }, [view]);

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

  const {
    selectedIds,
    canPaste,
    moveToIds,
    handleSelectClick,
    clearSelection,
    selectIds,
    handleCut,
    handlePasteInto,
    handleMoveTo,
    commitMoveTo,
    closeMoveTo,
  } = useInventorySelection({
    items,
    currentGroupId,
    visibleIds,
    moveItems,
    shortcutsEnabled: view === "dashboard" && !chromeDialogOpen,
  });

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
    onDragArmed: selectIds,
  });

  const dialogOpen = chromeDialogOpen || moveToIds !== null;

  useLockGuards({
    enabled: securityEnabled,
    suspended: dialogOpen,
    prefs: securityPrefs,
    onLock,
  });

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

  function handleConnectionPrefsChange(prefs: ConnectionPrefs) {
    setConnectionPrefs(prefs);
    saveConnectionPrefs(prefs);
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
    const payload = buildExportPayload(items, currentGroupId, identities);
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
    const payload = buildItemExportPayload(items, item.id, identities);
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

      const identityIdMap = new Map<string, string>();
      const nextIdentities = [...identities];
      for (const identity of parsed.identities ?? []) {
        const existingIdentity = nextIdentities.find(
          (item) =>
            item.id === identity.id ||
            item.name.trim().toLowerCase() === identity.name.trim().toLowerCase(),
        );
        if (existingIdentity) {
          identityIdMap.set(identity.id, existingIdentity.id);
          continue;
        }
        const newId = crypto.randomUUID();
        identityIdMap.set(identity.id, newId);
        nextIdentities.push({ ...identity, id: newId });
      }

      const merged = mergeImportedItems(
        items,
        parsed.items,
        currentGroupId,
        identityIdMap,
      );
      if (!merged.ok || !merged.items) {
        toast.error(!merged.ok ? merged.error : "Could not import items.");
        return;
      }

      replaceIdentities(nextIdentities);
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

  async function handleImportSsh(selected: SshImportCandidate[]) {
    setImportBusy(true);
    try {
      const incoming = buildSshImportItems(selected, items);
      const merged = mergeImportedItems(items, incoming, currentGroupId);
      if (!merged.ok || !merged.items) {
        toast.error(!merged.ok ? merged.error : "Could not import SSH hosts.");
        return;
      }

      replaceItems(merged.items);
      setImportOpen(false);
      const hostCount = selected.filter((candidate) => !candidate.duplicate).length;
      toast.success(
        currentGroup
          ? `Imported ${hostCount} SSH host${hostCount === 1 ? "" : "s"} into “${currentGroup.name}”.`
          : `Imported ${hostCount} SSH host${hostCount === 1 ? "" : "s"}.`,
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
        onOpenSftpForHost={
          activeTab?.session.kind === "ssh"
            ? () => {
                if (activeTab.session.kind === "ssh") {
                  openSftpResolvedHost(activeTab.session.host);
                }
              }
            : undefined
        }
        onOpenSshForHost={
          activeSftpHost ? () => connectResolvedHost(activeSftpHost) : undefined
        }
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
          connectionPrefs={connectionPrefs}
          appTheme={theme}
          onSelectTab={selectTab}
          onCloseTab={closeTab}
          onOpenLocalTerminal={openLocalTerminal}
          onConnectHost={connectResolvedHost}
          onDetachTab={handleDetachTab}
          onReattachTab={handleReattachTab}
          onFocusDetachedTab={handleFocusDetachedTab}
          onSplitPane={splitResolvedPane}
          onClosePane={handleClosePane}
          onSetActivePane={handleSetActivePane}
          onUpdateSplitRatio={handleUpdateSplitRatio}
        />

        {view === "dashboard" ? (
          <InventoryInteractionProvider
            value={{
              layout,
              selectedIds,
              draggingIds,
              draggingItem,
              dragCount,
              dragPointer,
              dragArmed,
              dropTarget,
              canPaste,
              beginPointerDrag,
              onSelectClick: handleSelectClick,
              onClearSelection: clearSelection,
              onOpenGroup: openGroup,
              onRenameGroup: setRenameGroupTarget,
              onConnectHost: connectResolvedHost,
              onOpenSftpHost: openSftpResolvedHost,
              onDuplicateHost: (host) =>
                setDuplicateHostInput(buildDuplicateHostInput(host)),
              onEditHost: setEditHostTarget,
              onExportItem: (item) => {
                void handleExportItem(item);
              },
              onDeleteItem: setDeleteTarget,
              onCut: handleCut,
              onPasteIntoCurrent: () => handlePasteInto(currentGroupId),
              onPasteIntoGroup: handlePasteInto,
              onMoveTo: handleMoveTo,
            }}
          >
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
              sortDir={sortDir}
              onSearchChange={setSearchQuery}
              onSetLayout={setInventoryLayout}
              onToggleSort={toggleSortDir}
              onOpenImport={() => setImportOpen(true)}
              onExport={() => void handleExport()}
              onCreateGroup={() => setCreateGroupOpen(true)}
              onCreateHost={() => setCreateHostOpen(true)}
              onGoToRoot={goToRoot}
              onGoToGroup={goToGroup}
            />
          </InventoryInteractionProvider>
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
              identities={identities}
              appTheme={theme}
              pendingSftpHost={pendingSftpHost}
              pendingRestore={pendingSftpRestore}
              onBlockingDialogChange={setSftpDialogOpen}
              onActiveRemoteHostChange={setActiveSftpHost}
              onPaneHostsChange={(leftId, rightId) => {
                setSftpLeftHostId(leftId);
                setSftpRightHostId(rightId);
              }}
            />
          </div>
        ) : null}

        {view === "tunnels" ? (
          <TunnelsView
            items={items}
            identities={identities}
            onBlockingDialogChange={setTunnelsDialogOpen}
          />
        ) : null}

        {view === "keys" ? (
          <IdentitiesView
            identities={identities}
            onCreate={() => setIdentityDialog("new")}
            onEdit={(identity) => setIdentityDialog(identity)}
            onDelete={setDeleteIdentity}
          />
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
        items={items}
        busy={importBusy}
        onClose={() => {
          if (!importBusy) setImportOpen(false);
        }}
        onImportJson={handleImportFile}
        onImportSsh={handleImportSsh}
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
        identities={identities}
        hosts={allSavedHosts}
        onClose={() => setCreateHostOpen(false)}
        onSubmit={(input) => unwrapSave(createHost(input), "Could not save host.")}
      />

      <HostDialog
        open={duplicateHostInput !== null}
        mode="duplicate"
        parentLabel={parentLabel}
        initialValues={duplicateHostInput}
        identities={identities}
        hosts={allSavedHosts}
        onClose={() => setDuplicateHostInput(null)}
        onSubmit={(input) => unwrapSave(createHost(input), "Could not duplicate host.")}
      />

      <HostDialog
        open={editHostTarget !== null}
        mode="edit"
        parentLabel={parentLabel}
        initialHost={editHostTarget}
        identities={identities}
        hosts={allSavedHosts}
        onClose={() => setEditHostTarget(null)}
        onSubmit={(input) =>
          editHostTarget
            ? unwrapSave(updateHost(editHostTarget.id, input), "Could not save host.")
            : { ok: false, error: "Could not save host." }
        }
      />

      <IdentityDialog
        open={identityDialog !== null}
        identity={identityDialog && identityDialog !== "new" ? identityDialog : null}
        onClose={() => setIdentityDialog(null)}
        onSubmit={(input) =>
          identityDialog && identityDialog !== "new"
            ? unwrapSave(updateIdentity(identityDialog.id, input), "Could not save identity.")
            : unwrapSave(createIdentity(input), "Could not save identity.")
        }
      />

      <ConfirmDeleteDialog
        open={deleteIdentity !== null}
        title="Delete identity"
        message={`Delete “${deleteIdentity?.name ?? ""}”? Hosts using it keep their last copied credentials.`}
        onClose={() => setDeleteIdentity(null)}
        onConfirm={() => {
          if (!deleteIdentity) return;
          removeIdentity(deleteIdentity.id);
          setDeleteIdentity(null);
        }}
        icon={<IconTrash size={22} stroke={1.75} aria-hidden />}
        confirmIcon={<IconTrash size={16} stroke={1.75} aria-hidden />}
        cancelIcon={<IconX size={16} stroke={1.75} aria-hidden />}
      />

      <MoveToDialog
        open={moveToIds !== null}
        items={items}
        movingIds={moveToIds ?? []}
        onClose={closeMoveTo}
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
          connectionPrefs={connectionPrefs}
          inventoryItems={items}
          inventoryIdentities={identities}
          securityEnabled={securityEnabled}
          securityPrefs={securityPrefs}
          onChangeTerminalPrefs={handleTerminalPrefsChange}
          onChangeConnectionPrefs={handleConnectionPrefsChange}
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
        onConnectHost={connectResolvedHost}
        onOpenSftpHost={openSftpResolvedHost}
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
