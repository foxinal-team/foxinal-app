import {
  IconArrowBackUp,
  IconArrowUpRight,
  IconPlugConnected,
  IconTerminal2,
  IconX,
} from "@tabler/icons-react";
import { TerminalSplitHost } from "@/components/terminal-split-host";
import { Button } from "@/components/ui/button";
import type { HostItem } from "@/inventory/types";
import type { SessionTab, SplitDirection, TerminalSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import type { TerminalPrefs } from "@/settings/terminalPrefs";

type SessionTabsBarProps = {
  tabs: SessionTab[];
  activeTab: SessionTab | null;
  sessionViewActive: boolean;
  detachedTabIds: Set<string>;
  allSavedHosts: HostItem[];
  terminalPrefs: TerminalPrefs;
  appTheme: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onDetachTab: (tab: SessionTab) => void;
  onReattachTab: (tabId: string) => void;
  onFocusDetachedTab: (tabId: string) => void;
  onSplitPane: (
    tabId: string,
    targetPaneId: string,
    direction: SplitDirection,
    session: TerminalSession,
  ) => void;
  onClosePane: (tabId: string, paneId: string) => void;
  onSetActivePane: (tabId: string, paneId: string) => void;
  onUpdateSplitRatio: (tabId: string, splitNodeId: string, ratio: number) => void;
};

export function SessionTabsBar({
  tabs,
  activeTab,
  sessionViewActive,
  detachedTabIds,
  allSavedHosts,
  terminalPrefs,
  appTheme,
  onSelectTab,
  onCloseTab,
  onDetachTab,
  onReattachTab,
  onFocusDetachedTab,
  onSplitPane,
  onClosePane,
  onSetActivePane,
  onUpdateSplitRatio,
}: SessionTabsBarProps) {
  if (tabs.length === 0) return null;

  return (
    <div
      className={cn(
        "mt-4 flex min-h-0 flex-col gap-2",
        sessionViewActive ? "flex-1" : "flex-none",
      )}
      data-parked={!sessionViewActive ? "" : undefined}
    >
      <div
        className="flex max-h-26 shrink-0 flex-wrap content-start items-center gap-1 overflow-x-hidden overflow-y-auto [scrollbar-width:thin]"
        role="tablist"
        aria-label="Open sessions"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          if (tabs.length === 0) return;
          e.preventDefault();
          const currentIndex = Math.max(
            0,
            tabs.findIndex((tab) => tab.id === activeTab?.id),
          );
          const delta = e.key === "ArrowRight" ? 1 : -1;
          const next = tabs[(currentIndex + delta + tabs.length) % tabs.length];
          if (!next) return;
          onSelectTab(next.id);
          window.requestAnimationFrame(() => {
            document.getElementById(`session-tab-${next.id}`)?.focus();
          });
        }}
      >
        {tabs.map((tab) => {
          const selected = tab.id === activeTab?.id && sessionViewActive;
          const isDetached = detachedTabIds.has(tab.id);
          return (
            <div
              key={tab.id}
              className={
                selected
                  ? "inline-flex max-w-56 flex-none items-center overflow-hidden rounded-sm border border-fox/45 bg-fox/10"
                  : "inline-flex max-w-56 flex-none items-center overflow-hidden rounded-sm border border-line bg-surface"
              }
            >
              <Button
                type="button"
                variant="ghost"
                id={`session-tab-${tab.id}`}
                role="tab"
                aria-selected={selected}
                aria-controls={`session-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                className="h-auto min-w-0 flex-1 justify-start gap-1.5 rounded-none py-1.5 pr-1 pl-2.5 text-[0.78rem] font-semibold text-ink shadow-none hover:bg-transparent"
                title={
                  isDetached
                    ? `${tab.title} (Detached) — Click to focus window`
                    : tab.subtitle
                }
                onClick={() => {
                  if (isDetached) {
                    onFocusDetachedTab(tab.id);
                  }
                  onSelectTab(tab.id);
                }}
              >
                <span className="grid shrink-0 place-items-center text-fox" aria-hidden>
                  {tab.session.kind === "local" ? (
                    <IconTerminal2 size={14} stroke={1.75} />
                  ) : (
                    <IconPlugConnected size={14} stroke={1.75} />
                  )}
                </span>
                <span className="truncate">{tab.title}</span>
                {isDetached ? (
                  <span className="ml-1 rounded-full bg-fox/20 px-1.5 py-0.2 text-[9px] font-semibold text-fox shrink-0">
                    Detached
                  </span>
                ) : null}
              </Button>

              {isDetached ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="size-6 rounded-[0.3rem] text-fox hover:text-fox-bright"
                  aria-label={`Re-attach ${tab.title}`}
                  title="Re-attach tab to main window"
                  onClick={(e) => {
                    e.stopPropagation();
                    onReattachTab(tab.id);
                  }}
                >
                  <IconArrowBackUp size={13} stroke={2} aria-hidden />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="size-6 rounded-[0.3rem] text-ink-muted hover:text-ink"
                  aria-label={`Detach ${tab.title}`}
                  title="Detach tab to new independent window"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDetachTab(tab);
                  }}
                >
                  <IconArrowUpRight size={13} stroke={2} aria-hidden />
                </Button>
              )}

              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="relative mr-0.5 size-6 rounded-[0.3rem] text-ink-muted hover:text-destructive after:absolute after:inset-[-0.35rem] after:content-['']"
                aria-label={`Close ${tab.title}`}
                title="Close tab"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
              >
                <IconX size={12} stroke={2} aria-hidden />
              </Button>
            </div>
          );
        })}
      </div>

      <div
        className={cn(
          "relative flex min-h-0 flex-1 flex-col",
          !sessionViewActive &&
            "absolute m-[-1px] h-px w-px overflow-hidden border-0 p-0 [clip:rect(0,0,0,0)] whitespace-nowrap",
        )}
        aria-hidden={!sessionViewActive}
        inert={!sessionViewActive ? true : undefined}
      >
        {tabs.map((tab) => {
          const paneActive = tab.id === activeTab?.id && sessionViewActive;
          const isDetached = detachedTabIds.has(tab.id);
          return (
            <div
              key={tab.id}
              id={`session-panel-${tab.id}`}
              className={paneActive ? "flex min-h-0 flex-1 flex-col" : "hidden"}
              role="tabpanel"
              aria-labelledby={`session-tab-${tab.id}`}
              aria-hidden={!paneActive}
              inert={!paneActive ? true : undefined}
            >
              {isDetached ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-edge/60 bg-surface/50 p-8 text-center">
                  <div className="flex size-12 items-center justify-center rounded-full bg-fox/10 text-fox">
                    <IconArrowUpRight size={24} stroke={1.8} />
                  </div>
                  <div className="max-w-sm">
                    <h3 className="font-semibold text-ink text-sm">
                      Session Running in Detached Window
                    </h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      This terminal session is active in a separate native window. You can move it across monitors and work concurrently.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onFocusDetachedTab(tab.id)}
                    >
                      Bring Window to Front
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      className="bg-fox hover:bg-fox-bright text-white"
                      onClick={() => onReattachTab(tab.id)}
                    >
                      Re-attach to Main Window
                    </Button>
                  </div>
                </div>
              ) : (
                <TerminalSplitHost
                  tab={tab}
                  active={paneActive}
                  hosts={allSavedHosts}
                  onCloseTab={() => onCloseTab(tab.id)}
                  onSplitPane={onSplitPane}
                  onClosePane={onClosePane}
                  onSetActivePane={onSetActivePane}
                  onUpdateRatio={onUpdateSplitRatio}
                  terminalPrefs={terminalPrefs}
                  appTheme={appTheme}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
