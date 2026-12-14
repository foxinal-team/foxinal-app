import { useEffect, useState } from "react";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
  IconArrowBackUp,
  IconTerminal2,
  IconX,
} from "@tabler/icons-react";
import { BrandMark } from "@/components/brand-mark";
import { TerminalSplitHost } from "@/components/terminal-split-host";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/useTheme";
import { loadInventory } from "@/inventory/store";
import type { HostItem } from "@/inventory/types";
import {
  clearPopoutTabData,
  closeDetachedWindow,
  loadPopoutTabDataHydrated,
  REATTACH_EVENT,
  savePopoutTabData,
  type ReattachPayload,
} from "@/lib/popout";
import {
  collectLeaves,
  removeLeafFromTree,
  splitLeafInTree,
  updateSplitNodeRatio,
  type SessionTab,
  type SplitDirection,
  type TerminalSession,
} from "@/lib/sessions";
import { isApplePlatform, matchTerminalShortcut } from "@/lib/shortcuts";
import {
  loadConnectionPrefs,
  type ConnectionPrefs,
} from "@/settings/connectionPrefs";
import {
  loadTerminalPrefs,
  type TerminalPrefs,
} from "@/settings/terminalPrefs";

export type PopoutWindowContainerProps = {
  tabId: string;
  kind?: "terminal" | "sftp";
};

export function PopoutWindowContainer({
  tabId,
}: PopoutWindowContainerProps) {
  const { theme, setTheme, label: themeLabel } = useTheme();
  const [terminalPrefs] = useState<TerminalPrefs>(() => loadTerminalPrefs());
  const [connectionPrefs] = useState<ConnectionPrefs>(() =>
    loadConnectionPrefs(),
  );
  const [tab, setTab] = useState<SessionTab | null>(null);
  const [ready, setReady] = useState(false);
  const [hosts] = useState<HostItem[]>(() => {
    const inv = loadInventory();
    return inv.items.filter((item): item is HostItem => item.kind === "host");
  });

  useEffect(() => {
    let cancelled = false;
    void loadPopoutTabDataHydrated(tabId).then((hydrated) => {
      if (cancelled) return;
      setTab(hydrated);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [tabId]);

  // Re-attach back to main window
  async function handleReattach() {
    if (tab) {
      savePopoutTabData(tab.id, tab);
      const payload: ReattachPayload = { tabId: tab.id, tab };
      try {
        await emit(REATTACH_EVENT, payload);
      } catch (err) {
        console.error("Failed to emit reattach event:", err);
      }
    }
    clearPopoutTabData(tabId);
    try {
      const win = getCurrentWebviewWindow();
      await win.close();
    } catch {
      await closeDetachedWindow(tabId).catch(() => {});
      window.close();
    }
  }

  // Handle closing the entire session
  async function handleCloseWindow() {
    clearPopoutTabData(tabId);
    try {
      const win = getCurrentWebviewWindow();
      await win.close();
    } catch {
      await closeDetachedWindow(tabId).catch(() => {});
      window.close();
    }
  }

  // Split pane handlers
  function handleSplitPane(
    _tId: string,
    targetLeafId: string,
    direction: SplitDirection,
    newSession: TerminalSession,
  ) {
    if (!tab) return;
    const { root, newLeafId } = splitLeafInTree(
      tab.layout,
      targetLeafId,
      direction,
      newSession,
    );
    const updated: SessionTab = {
      ...tab,
      layout: root,
      activePaneId: newLeafId || tab.activePaneId,
    };
    setTab(updated);
    savePopoutTabData(tab.id, updated);
  }

  function handleClosePane(_tId: string, leafId: string) {
    if (!tab) return;
    const nextTree = removeLeafFromTree(tab.layout, leafId);
    if (!nextTree) {
      void handleCloseWindow();
      return;
    }
    const remainingLeaves = collectLeaves(nextTree);
    const updated: SessionTab = {
      ...tab,
      layout: nextTree,
      activePaneId:
        tab.activePaneId === leafId
          ? remainingLeaves[0]?.id || ""
          : tab.activePaneId,
    };
    setTab(updated);
    savePopoutTabData(tab.id, updated);
  }

  function handleSetActivePane(_tId: string, paneId: string) {
    if (!tab || tab.activePaneId === paneId) return;
    const updated: SessionTab = {
      ...tab,
      activePaneId: paneId,
    };
    setTab(updated);
    savePopoutTabData(tab.id, updated);
  }

  function handleUpdateSplitRatio(
    _tId: string,
    splitId: string,
    ratio: number,
  ) {
    if (!tab) return;
    const nextTree = updateSplitNodeRatio(tab.layout, splitId, ratio);
    const updated: SessionTab = {
      ...tab,
      layout: nextTree,
    };
    setTab(updated);
    savePopoutTabData(tab.id, updated);
  }

  // Cross-platform close-pane / switch-pane shortcuts in detached window
  useEffect(() => {
    const isMac = isApplePlatform();
    const onKeyDown = (e: KeyboardEvent) => {
      if (!tab) return;
      const action = matchTerminalShortcut(e, isMac);
      if (!action) return;

      if (action.type === "close-pane") {
        e.preventDefault();
        const leaves = collectLeaves(tab.layout);
        if (leaves.length > 1 && tab.activePaneId) {
          handleClosePane(tab.id, tab.activePaneId);
        } else {
          void handleCloseWindow();
        }
        return;
      }

      if (action.type === "pane-prev" || action.type === "pane-next") {
        const leaves = collectLeaves(tab.layout);
        if (leaves.length <= 1) return;
        e.preventDefault();
        const curIdx = leaves.findIndex((l) => l.id === tab.activePaneId);
        const base = curIdx >= 0 ? curIdx : 0;
        const delta = action.type === "pane-next" ? 1 : -1;
        const targetLeaf =
          leaves[(base + delta + leaves.length) % leaves.length];
        if (targetLeaf) handleSetActivePane(tab.id, targetLeaf.id);
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [tab]);

  // Automatically signal re-attachment on window unload so session isn't lost
  useEffect(() => {
    const onBeforeUnload = () => {
      if (tab) {
        savePopoutTabData(tab.id, tab);
        emit(REATTACH_EVENT, { tabId: tab.id, tab }).catch(() => {});
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [tab]);

  if (!ready) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-canvas p-6 text-ink">
        <BrandMark />
        <p className="text-sm text-ink-muted">Loading session…</p>
      </div>
    );
  }

  if (!tab) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-canvas p-6 text-ink">
        <BrandMark />
        <p className="text-sm text-ink-muted">
          Session data not found, locked, or has been closed.
        </p>
        <Button variant="outline" size="sm" onClick={handleCloseWindow}>
          Close Window
        </Button>
      </div>
    );
  }

  const panes = collectLeaves(tab.layout);
  const uniqueTitles = Array.from(new Set(panes.map((p) => p.title)));
  const headerTitle =
    panes.length <= 1
      ? tab.title
      : uniqueTitles.length === 1
        ? uniqueTitles[0]
        : uniqueTitles.slice(0, 2).join(" · ") +
          (uniqueTitles.length > 2 ? ` +${uniqueTitles.length - 2}` : "");
  const headerSubtitle =
    panes.length <= 1 ? tab.subtitle : `Split view · ${panes.length} panes`;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-canvas text-ink select-none">
      {/* Popout Header Bar */}
      <header
        className="flex h-11 shrink-0 items-center justify-between border-b border-line bg-surface/80 px-3 backdrop-blur-md"
        data-tauri-drag-region
      >
        <div className="flex items-center gap-2.5 min-w-0" data-tauri-drag-region>
          <div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-fox/12 text-fox">
            <IconTerminal2 size={15} stroke={1.8} />
          </div>
          <div className="min-w-0 flex items-baseline gap-2">
            <span className="truncate text-xs font-semibold text-ink">
              {headerTitle}
            </span>
            {headerSubtitle ? (
              <span className="hidden truncate text-[11px] text-ink-muted sm:inline">
                {headerSubtitle}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ThemeToggle
            theme={theme}
            label={themeLabel}
            onSelectTheme={setTheme}
            className="size-7"
          />

          <div className="h-4 w-px bg-line mx-0.5" />

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 px-2.5 text-xs font-medium bg-surface/70 hover:bg-surface-hover"
            onClick={handleReattach}
            title="Re-attach this terminal tab back to main Foxinal window"
          >
            <IconArrowBackUp size={14} stroke={1.85} />
            <span>Attach Back</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-7 text-ink-muted hover:text-destructive hover:bg-destructive/10"
            title="Close Terminal Session"
            onClick={handleCloseWindow}
          >
            <IconX size={15} stroke={1.75} />
          </Button>
        </div>
      </header>

      {/* Main Full-Window Terminal Host */}
      <div className="flex min-h-0 flex-1 flex-col p-2.5 pt-2">
        <TerminalSplitHost
          tab={tab}
          active={true}
          isDetached={true}
          hosts={hosts}
          onCloseTab={handleCloseWindow}
          onSplitPane={handleSplitPane}
          onClosePane={handleClosePane}
          onSetActivePane={handleSetActivePane}
          onUpdateRatio={handleUpdateSplitRatio}
          terminalPrefs={terminalPrefs}
          connectionPrefs={connectionPrefs}
          appTheme={theme}
        />
      </div>
    </div>
  );
}
