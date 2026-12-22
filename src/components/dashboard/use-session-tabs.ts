import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import type { HostItem } from "@/inventory/types";
import {
  clearPopoutTabData,
  closeDetachedWindow,
  focusDetachedWindow,
  loadPopoutTabDataHydrated,
  openDetachedWindow,
  REATTACH_EVENT,
  type ReattachPayload,
} from "@/lib/popout";
import {
  collectLeaves,
  createHostTab,
  createLeaf,
  createLocalTab,
  removeLeafFromTree,
  splitLeafInTree,
  updateSplitNodeRatio,
  type SessionTab,
  type SplitDirection,
  type TerminalSession,
} from "@/lib/sessions";
import { toast } from "@/lib/toast";

export function useSessionTabs(onActivateSessionView: () => void, onAllTabsClosed: () => void) {
  const [tabs, setTabs] = useState<SessionTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [detachedTabIds, setDetachedTabIds] = useState<Set<string>>(() => new Set());

  const activeTab =
    tabs.find((tab) => tab.id === activeTabId) ?? tabs[tabs.length - 1] ?? null;

  function openTab(tab: SessionTab) {
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    onActivateSessionView();
  }

  function openLocalTerminal() {
    openTab(createLocalTab());
  }

  function connectToHost(host: HostItem, jump?: HostItem | null) {
    openTab(createHostTab(host, jump));
  }

  function restoreTabs(nextTabs: SessionTab[], nextActiveTabId: string | null) {
    setTabs(nextTabs);
    setActiveTabId(
      nextActiveTabId && nextTabs.some((tab) => tab.id === nextActiveTabId)
        ? nextActiveTabId
        : (nextTabs[0]?.id ?? null),
    );
  }

  function selectTab(id: string) {
    setActiveTabId(id);
    onActivateSessionView();
  }

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let active = true;
    try {
      listen<ReattachPayload>(REATTACH_EVENT, (event) => {
        void (async () => {
          const payload = event.payload;
          if (!payload || !payload.tabId) return;
          const { tabId, tab: incomingTab } = payload;
          const latestTab =
            incomingTab || (await loadPopoutTabDataHydrated(tabId));

          setDetachedTabIds((prev) => {
            const next = new Set(prev);
            next.delete(tabId);
            return next;
          });

          if (latestTab) {
            setTabs((prev) => {
              const exists = prev.some((t) => t.id === tabId);
              if (exists) {
                return prev.map((t) => (t.id === tabId ? latestTab : t));
              }
              return [...prev, latestTab];
            });
          }
          clearPopoutTabData(tabId);
          closeDetachedWindow(tabId).catch(() => {});
          setActiveTabId(tabId);
          onActivateSessionView();
          toast.success(
            `Session "${latestTab?.title ?? "Terminal"}" re-attached.`,
          );
        })();
      })
        .then((fn) => {
          if (!active) fn();
          else unlisten = fn;
        })
        .catch(() => {});
    } catch {
      // Ignore when running outside Tauri Webview (e.g. plain browser dev preview).
    }

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [onActivateSessionView]);

  async function handleDetachTab(tab: SessionTab) {
    try {
      await openDetachedWindow(tab);
      setDetachedTabIds((prev) => new Set(prev).add(tab.id));
      toast.info(`Tab "${tab.title}" popped out into separate window.`);
    } catch (err) {
      toast.error(`Failed to pop out window: ${String(err)}`);
    }
  }

  async function handleReattachTab(tabId: string) {
    const latestTab = await loadPopoutTabDataHydrated(tabId);
    setDetachedTabIds((prev) => {
      const next = new Set(prev);
      next.delete(tabId);
      return next;
    });

    if (latestTab) {
      setTabs((prev) => {
        const exists = prev.some((t) => t.id === tabId);
        if (exists) {
          return prev.map((t) => (t.id === tabId ? latestTab : t));
        }
        return [...prev, latestTab];
      });
    }
    clearPopoutTabData(tabId);
    closeDetachedWindow(tabId).catch(() => {});
    selectTab(tabId);
    toast.success(`Session "${latestTab?.title ?? "Terminal"}" re-attached.`);
  }

  function handleFocusDetachedTab(tabId: string) {
    focusDetachedWindow(tabId).catch(() => {});
  }

  function closeTab(id: string) {
    if (detachedTabIds.has(id)) {
      closeDetachedWindow(id).catch(() => {});
      clearPopoutTabData(id);
      setDetachedTabIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
    setTabs((prev) => {
      const index = prev.findIndex((tab) => tab.id === id);
      if (index === -1) return prev;
      const next = prev.filter((tab) => tab.id !== id);

      setActiveTabId((current) => {
        if (current !== id) return current;
        if (next.length === 0) return null;
        const fallback = next[Math.min(index, next.length - 1)];
        return fallback.id;
      });

      if (next.length === 0) {
        onAllTabsClosed();
      }

      return next;
    });
  }

  function handleSplitPane(
    tabId: string,
    targetPaneId: string,
    direction: SplitDirection,
    session: TerminalSession,
  ) {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== tabId) return tab;
        const currentLayout = tab.layout || createLeaf(tab.session);
        const { root, newLeafId } = splitLeafInTree(
          currentLayout,
          targetPaneId,
          direction,
          session,
        );
        return {
          ...tab,
          layout: root,
          activePaneId: newLeafId || tab.activePaneId,
        };
      }),
    );
  }

  function handleClosePane(tabId: string, paneId: string) {
    setTabs((prev) => {
      const tabIndex = prev.findIndex((t) => t.id === tabId);
      if (tabIndex === -1) return prev;
      const tab = prev[tabIndex];
      const currentLayout = tab.layout || createLeaf(tab.session);
      const newLayout = removeLeafFromTree(currentLayout, paneId);
      if (!newLayout) {
        closeTab(tabId);
        return prev.filter((t) => t.id !== tabId);
      }
      const remainingLeaves = collectLeaves(newLayout);
      const nextActiveId =
        tab.activePaneId === paneId
          ? remainingLeaves[0]?.id || ""
          : tab.activePaneId;
      const nextTabs = [...prev];
      nextTabs[tabIndex] = {
        ...tab,
        layout: newLayout,
        activePaneId: nextActiveId,
      };
      return nextTabs;
    });
  }

  function handleUpdateSplitRatio(
    tabId: string,
    splitNodeId: string,
    ratio: number,
  ) {
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== tabId || !tab.layout) return tab;
        return {
          ...tab,
          layout: updateSplitNodeRatio(tab.layout, splitNodeId, ratio),
        };
      }),
    );
  }

  function handleSetActivePane(tabId: string, paneId: string) {
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === tabId && tab.activePaneId !== paneId
          ? { ...tab, activePaneId: paneId }
          : tab,
      ),
    );
  }

  return {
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
  };
}
