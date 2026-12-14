import { useEffect, useRef, useState } from "react";
import {
  IconArrowBackUp,
  IconArrowUpRight,
  IconChevronDown,
  IconPlugConnected,
  IconPlus,
  IconSearch,
  IconTerminal2,
  IconX,
} from "@tabler/icons-react";
import { HostOsIcon } from "@/components/host-badge";
import { TerminalSplitHost } from "@/components/terminal-split-host";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { resolveHostOsBadge } from "@/inventory/badges";
import {
  hostSummary,
  matchesInventorySearch,
  type HostItem,
} from "@/inventory/types";
import type { SessionTab, SplitDirection, TerminalSession } from "@/lib/sessions";
import { isApplePlatform } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import type { ConnectionPrefs } from "@/settings/connectionPrefs";
import type { TerminalPrefs } from "@/settings/terminalPrefs";

type SessionTabsBarProps = {
  tabs: SessionTab[];
  activeTab: SessionTab | null;
  sessionViewActive: boolean;
  detachedTabIds: Set<string>;
  allSavedHosts: HostItem[];
  terminalPrefs: TerminalPrefs;
  connectionPrefs: ConnectionPrefs;
  appTheme: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onOpenLocalTerminal?: () => void;
  onConnectHost?: (host: HostItem) => void;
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
  connectionPrefs,
  appTheme,
  onSelectTab,
  onCloseTab,
  onOpenLocalTerminal,
  onConnectHost,
  onDetachTab,
  onReattachTab,
  onFocusDetachedTab,
  onSplitPane,
  onClosePane,
  onSetActivePane,
  onUpdateSplitRatio,
}: SessionTabsBarProps) {
  type RenderedTab = {
    tab: SessionTab;
    closing: boolean;
    collapsed: boolean;
    entering: boolean;
  };
  type BarPhase = "closed" | "opening" | "open" | "closing";

  const [renderedTabs, setRenderedTabs] = useState<RenderedTab[]>(() =>
    tabs.map((tab) => ({ tab, closing: false, collapsed: false, entering: false })),
  );
  const [barPhase, setBarPhase] = useState<BarPhase>(() =>
    tabs.length > 0 ? "open" : "closed",
  );
  const [newTabOpen, setNewTabOpen] = useState(false);
  const [newTabFilter, setNewTabFilter] = useState("");
  const cleanupTimersRef = useRef<Map<string, number>>(new Map());
  const barTimerRef = useRef<number | null>(null);
  const prevTabsCountRef = useRef<number>(tabs.length);
  const prevLiveIdsRef = useRef<Set<string>>(new Set(tabs.map((t) => t.id)));

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const prevCount = prevTabsCountRef.current;
    prevTabsCountRef.current = tabs.length;

    const prevLiveIds = prevLiveIdsRef.current;
    const liveIds = new Set(tabs.map((t) => t.id));
    prevLiveIdsRef.current = liveIds;

    if (barTimerRef.current !== null) {
      window.clearTimeout(barTimerRef.current);
      barTimerRef.current = null;
    }

    if (tabs.length > 0 && prevCount === 0) {
      if (prefersReducedMotion) {
        setBarPhase("open");
      } else {
        setBarPhase("opening");
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            setBarPhase("open");
          });
        });
      }
    } else if (tabs.length === 0 && prevCount > 0) {
      if (prefersReducedMotion) {
        setBarPhase("closed");
      } else {
        setBarPhase("closing");
        barTimerRef.current = window.setTimeout(() => {
          barTimerRef.current = null;
          setBarPhase("closed");
          setRenderedTabs([]);
        }, 220);
      }
    } else if (tabs.length > 0) {
      setBarPhase("open");
    }

    const liveById = new Map(tabs.map((t) => [t.id, t]));
    const animateEnter = !prefersReducedMotion && prevCount > 0;
    const newlyEnteringIds = animateEnter
      ? tabs.filter((t) => !prevLiveIds.has(t.id)).map((t) => t.id)
      : [];
    const newlyClosingIds = !prefersReducedMotion
      ? Array.from(prevLiveIds).filter((id) => !liveIds.has(id))
      : [];

    for (const id of liveIds) {
      const pendingTimer = cleanupTimersRef.current.get(id);
      if (pendingTimer !== undefined) {
        window.clearTimeout(pendingTimer);
        cleanupTimersRef.current.delete(id);
      }
    }

    const enteringSet = new Set(newlyEnteringIds);

    setRenderedTabs((prev) => {
      if (liveIds.size === 0 && prefersReducedMotion) return [];

      const next: RenderedTab[] = [];
      const seenLiveIds = new Set<string>();

      for (const entry of prev) {
        const updated = liveById.get(entry.tab.id);
        if (updated) {
          next.push({
            tab: updated,
            closing: false,
            collapsed: false,
            entering: enteringSet.has(entry.tab.id) || entry.entering,
          });
          seenLiveIds.add(entry.tab.id);
        } else if (!prefersReducedMotion) {
          next.push({
            tab: entry.tab,
            closing: true,
            collapsed: entry.collapsed,
            entering: false,
          });
        }
      }

      // Append any newly added tabs in their live order
      for (const tab of tabs) {
        if (!seenLiveIds.has(tab.id)) {
          next.push({
            tab,
            closing: false,
            collapsed: false,
            entering: enteringSet.has(tab.id),
          });
        }
      }

      return next;
    });

    if (newlyClosingIds.length > 0 || newlyEnteringIds.length > 0) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setRenderedTabs((prev) =>
            prev.map((entry) => {
              if (entry.closing && !entry.collapsed) {
                return { ...entry, collapsed: true };
              }
              if (entry.entering) {
                return { ...entry, entering: false };
              }
              return entry;
            }),
          );
        });
      });

      if (tabs.length > 0) {
        for (const id of newlyClosingIds) {
          const timer = window.setTimeout(() => {
            cleanupTimersRef.current.delete(id);
            setRenderedTabs((prev) =>
              prev.filter((entry) => !(entry.tab.id === id && entry.closing)),
            );
          }, 220);
          cleanupTimersRef.current.set(id, timer);
        }
      }
    }
  }, [tabs]);

  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      if (barTimerRef.current !== null) {
        window.clearTimeout(barTimerRef.current);
      }
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!activeTab) return;
    const el = document.getElementById(`session-tab-${activeTab.id}`);
    el?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
      behavior: "smooth",
    });
  }, [activeTab?.id, tabs.length]);

  if (tabs.length === 0 && barPhase === "closed") return null;

  const barCollapsed = barPhase === "opening" || barPhase === "closing" || barPhase === "closed";
  const modKey = isApplePlatform() ? "⌘" : "Ctrl+";

  const localTabsCount = tabs.filter((t) => t.session.kind === "local").length;
  const displayTitleById = new Map<string, string>();
  const liveIndexById = new Map<string, number>();
  let localCounter = 0;
  tabs.forEach((t, i) => {
    liveIndexById.set(t.id, i);
    if (t.session.kind === "local" && localTabsCount > 1) {
      localCounter += 1;
      displayTitleById.set(t.id, `${t.title} ${localCounter}`);
    } else {
      displayTitleById.set(t.id, t.title);
    }
  });

  const closeOtherTabs = (keepId: string) => {
    for (const t of tabs) {
      if (t.id !== keepId && !detachedTabIds.has(t.id)) {
        onCloseTab(t.id);
      }
    }
  };

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col transition-[margin-top] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        barCollapsed ? "mt-0" : "mt-4",
        tabs.length > 0 ? "gap-2" : "gap-0",
        sessionViewActive ? "flex-1" : "flex-none",
      )}
      data-parked={!sessionViewActive ? "" : undefined}
    >
      <div
        className={cn(
          "grid shrink-0 transition-[grid-template-rows,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
          barCollapsed
            ? "pointer-events-none grid-rows-[0fr] -translate-y-1 opacity-0"
            : "grid-rows-[1fr] translate-y-0 opacity-100",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex shrink-0 items-center gap-2">
        <div className="relative w-fit min-w-0 max-w-full overflow-hidden rounded-lg border border-line bg-surface p-0.5 backdrop-blur-[var(--blur-sm)]">
          <div
            className="flex min-w-0 flex-nowrap items-stretch gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
            {renderedTabs.map((entry, index) => {
              const { tab, closing, collapsed, entering } = entry;
              const displayTitle = displayTitleById.get(tab.id) ?? tab.title;
              const liveIndex = liveIndexById.get(tab.id);
              const shortcutHint =
                liveIndex !== undefined && liveIndex < 9
                  ? `${modKey}${liveIndex + 1}`
                  : null;
              const selected = !closing && tab.id === activeTab?.id && sessionViewActive;
              const isDetached = !closing && detachedTabIds.has(tab.id);
              const isHighlighted = selected || isDetached;

              const nextEntry = renderedTabs[index + 1];
              const nextIsHighlighted =
                nextEntry !== undefined &&
                !nextEntry.closing &&
                ((nextEntry.tab.id === activeTab?.id && sessionViewActive) ||
                  detachedTabIds.has(nextEntry.tab.id));
              const showTrailingDivider =
                !closing &&
                nextEntry !== undefined &&
                !nextEntry.closing &&
                !isHighlighted &&
                !nextIsHighlighted;

              if (closing) {
                return (
                  <div
                    key={tab.id}
                    aria-hidden
                    className={cn(
                      "pointer-events-none flex items-center overflow-hidden transition-[flex-grow,flex-basis,min-width,max-width,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                      collapsed
                        ? "min-w-0 max-w-0 flex-[0_0_0px] scale-95 opacity-0"
                        : "min-w-36 max-w-56 flex-1 shrink-0 scale-100 opacity-100",
                    )}
                  >
                    <div className="flex w-full min-w-0 items-center gap-2 rounded-md border border-transparent px-2.5 py-1.5 text-[0.78rem] font-semibold text-ink-muted">
                      <span className="grid shrink-0 place-items-center text-fox/70">
                        {tab.session.kind === "local" ? (
                          <IconTerminal2 size={14} stroke={1.75} />
                        ) : (
                          <IconPlugConnected size={14} stroke={1.75} />
                        )}
                      </span>
                      <span className="truncate">{tab.title}</span>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={tab.id}
                  className={cn(
                    "flex items-center overflow-hidden transition-[flex-grow,flex-basis,min-width,max-width,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                    entering
                      ? "min-w-0 max-w-0 flex-[0_0_0px] scale-95 opacity-0"
                      : "min-w-36 max-w-56 flex-1 shrink-0 scale-100 opacity-100",
                  )}
                >
                  <ContextMenu>
                    <ContextMenuTrigger asChild>
                      <div
                        className={cn(
                          "group/tab relative flex w-full min-w-0 items-center overflow-hidden rounded-[6px] transition-[color,background-color,box-shadow] duration-150 ease-[var(--ease-fox)]",
                          selected
                            ? "bg-surface-solid text-ink shadow-(--shadow-xs)"
                            : "bg-transparent text-ink-muted hover:bg-foreground/[0.04] hover:text-ink",
                        )}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          id={`session-tab-${tab.id}`}
                          role="tab"
                          aria-selected={selected}
                          aria-controls={`session-panel-${tab.id}`}
                          tabIndex={selected ? 0 : -1}
                          className={cn(
                            "h-auto min-w-0 flex-1 justify-start gap-2 rounded-none py-1.5 pl-2.5 text-[0.78rem] font-semibold text-inherit shadow-none hover:bg-transparent",
                            isHighlighted ? "pr-1" : "pr-2.5",
                          )}
                          title={
                            isDetached
                              ? `${displayTitle} (Detached) — Click to focus window`
                              : shortcutHint
                                ? `${displayTitle} · ${tab.subtitle} (${shortcutHint})`
                                : `${displayTitle} · ${tab.subtitle}`
                          }
                          onClick={() => {
                            if (isDetached) {
                              onFocusDetachedTab(tab.id);
                            }
                            onSelectTab(tab.id);
                          }}
                          onAuxClick={(e) => {
                            if (e.button === 1 && !isDetached) {
                              e.preventDefault();
                              onCloseTab(tab.id);
                            }
                          }}
                        >
                          <span
                            className={cn(
                              "grid shrink-0 place-items-center",
                              selected ? "text-fox" : "text-fox/80",
                            )}
                            aria-hidden
                          >
                            {tab.session.kind === "local" ? (
                              <IconTerminal2 size={14} stroke={1.75} />
                            ) : (() => {
                              const sshSession = tab.session;
                              const liveHost =
                                allSavedHosts.find(
                                  (h) => h.id === sshSession.host.id,
                                ) ?? sshSession.host;
                              const os = resolveHostOsBadge(liveHost);
                              return os ? (
                                <HostOsIcon os={os} size={14} stroke={1.75} />
                              ) : (
                                <IconPlugConnected size={14} stroke={1.75} />
                              );
                            })()}
                          </span>
                          <span className="truncate">{displayTitle}</span>
                          {isDetached ? (
                            <span className="ml-0.5 shrink-0 rounded-full bg-fox/15 px-1.5 py-0.2 text-[9px] font-semibold text-fox">
                              Detached
                            </span>
                          ) : null}
                        </Button>

                        <div
                          className={cn(
                            "flex shrink-0 items-center transition-opacity duration-150",
                            isHighlighted
                              ? "pr-0.5 opacity-100"
                              : "pointer-events-none absolute inset-y-0 right-0 bg-gradient-to-l from-surface-solid via-surface-solid/95 to-transparent pr-0.5 pl-4 opacity-0 group-hover/tab:pointer-events-auto group-hover/tab:opacity-100 group-focus-within/tab:pointer-events-auto group-focus-within/tab:opacity-100",
                          )}
                        >
                          {isDetached ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="relative size-7 rounded-[0.3rem] text-fox hover:text-fox-bright after:absolute after:inset-[-0.2rem] after:content-['']"
                              aria-label={`Re-attach ${tab.title}`}
                              title="Re-attach tab to main window"
                              onClick={(e) => {
                                e.stopPropagation();
                                onReattachTab(tab.id);
                              }}
                            >
                              <IconArrowBackUp size={13} stroke={1.75} aria-hidden />
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              className="relative size-7 rounded-[0.3rem] text-ink-muted hover:text-ink after:absolute after:inset-[-0.2rem] after:content-['']"
                              aria-label={`Detach ${tab.title}`}
                              title="Detach tab to new independent window"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDetachTab(tab);
                              }}
                            >
                              <IconArrowUpRight size={13} stroke={1.75} aria-hidden />
                            </Button>
                          )}

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            className="relative size-7 rounded-[0.3rem] text-ink-muted hover:text-destructive after:absolute after:inset-[-0.25rem] after:content-['']"
                            aria-label={`Close ${tab.title}`}
                            title="Close tab"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCloseTab(tab.id);
                            }}
                          >
                            <IconX size={12} stroke={1.75} aria-hidden />
                          </Button>
                        </div>
                      </div>
                    </ContextMenuTrigger>

                    <ContextMenuContent className="w-48">
                      {isDetached ? (
                        <ContextMenuItem onSelect={() => onReattachTab(tab.id)}>
                          <IconArrowBackUp size={15} stroke={1.75} aria-hidden />
                          Re-attach to Window
                        </ContextMenuItem>
                      ) : (
                        <ContextMenuItem onSelect={() => onDetachTab(tab)}>
                          <IconArrowUpRight size={15} stroke={1.75} aria-hidden />
                          Detach to Window
                        </ContextMenuItem>
                      )}
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        variant="destructive"
                        onSelect={() => onCloseTab(tab.id)}
                      >
                        <IconX size={15} stroke={1.75} aria-hidden />
                        Close Tab
                      </ContextMenuItem>
                      {tabs.length > 1 ? (
                        <ContextMenuItem onSelect={() => closeOtherTabs(tab.id)}>
                          <IconX size={15} stroke={1.75} aria-hidden />
                          Close Other Tabs
                        </ContextMenuItem>
                      ) : null}
                    </ContextMenuContent>
                  </ContextMenu>

                  {showTrailingDivider ? (
                    <span
                      aria-hidden
                      className="mx-0.5 h-4 w-px shrink-0 bg-line/90"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
          {tabs.length > 4 ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-1 right-1 w-6 rounded-r-md bg-gradient-to-l from-surface/90 to-transparent"
            />
          ) : null}
        </div>

        {onOpenLocalTerminal || (onConnectHost && allSavedHosts.length > 0) ? (
          onConnectHost && allSavedHosts.length > 0 ? (
            <Popover
              open={newTabOpen}
              onOpenChange={(open) => {
                setNewTabOpen(open);
                if (!open) setNewTabFilter("");
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0 rounded-lg border-line bg-surface/65 text-ink-muted hover:border-line-strong hover:text-ink"
                  aria-label="New session tab"
                  title="New local or SSH tab"
                >
                  <IconPlus size={15} stroke={1.75} aria-hidden />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-2 text-[0.76rem]">
                {onOpenLocalTerminal ? (
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2 py-1.5 text-left text-ink transition-colors hover:bg-surface-hover"
                    onClick={() => {
                      setNewTabOpen(false);
                      onOpenLocalTerminal();
                    }}
                  >
                    <IconTerminal2
                      size={15}
                      stroke={1.75}
                      className="shrink-0 text-fox"
                      aria-hidden
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">New Local Terminal</span>
                      <span className="text-[0.68rem] text-ink-muted">
                        Your OS shell
                      </span>
                    </span>
                  </button>
                ) : null}

                <div className="my-1.5 border-t border-line/70" />

                <p className="m-0 mb-1 px-2 text-[0.66rem] font-semibold tracking-wider text-ink-muted uppercase">
                  SSH Hosts
                </p>

                {allSavedHosts.length > 4 ? (
                  <label className="mx-1 mb-1.5 flex h-7 items-center gap-1.5 rounded-sm border border-line/80 bg-[var(--field-bg)] px-2 focus-within:border-fox/45">
                    <IconSearch
                      size={12}
                      stroke={1.75}
                      className="shrink-0 text-ink-muted"
                      aria-hidden
                    />
                    <input
                      type="search"
                      value={newTabFilter}
                      onChange={(e) => setNewTabFilter(e.target.value)}
                      placeholder="Filter hosts…"
                      aria-label="Filter SSH hosts"
                      className="w-full border-0 bg-transparent text-[0.72rem] text-ink outline-none placeholder:text-ink-muted/70"
                    />
                  </label>
                ) : null}

                <div className="max-h-52 space-y-0.5 overflow-y-auto [scrollbar-width:thin]">
                  {allSavedHosts
                    .filter((h) =>
                      newTabFilter.trim()
                        ? matchesInventorySearch(h, newTabFilter)
                        : true,
                    )
                    .map((host) => (
                      <button
                        key={host.id}
                        type="button"
                        className="flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2 py-1.5 text-left text-ink transition-colors hover:bg-surface-hover"
                        onClick={() => {
                          setNewTabOpen(false);
                          setNewTabFilter("");
                          onConnectHost(host);
                        }}
                      >
                        <IconPlugConnected
                          size={14}
                          stroke={1.75}
                          className="shrink-0 text-fox"
                          aria-hidden
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate font-medium">{host.name}</span>
                          <span className="truncate text-[0.68rem] text-ink-muted">
                            {hostSummary(host)}
                          </span>
                        </span>
                      </button>
                    ))}
                </div>
              </PopoverContent>
            </Popover>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9 shrink-0 rounded-lg border-line bg-surface/65 text-ink-muted hover:border-line-strong hover:text-ink"
              aria-label="New local terminal"
              title="New local terminal"
              onClick={onOpenLocalTerminal}
            >
              <IconPlus size={15} stroke={1.75} aria-hidden />
            </Button>
          )
        ) : null}

        {tabs.length > 1 ? (
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 shrink-0 gap-1 rounded-lg border-line bg-surface/65 px-2.5 text-xs font-semibold tabular-nums text-ink-muted hover:border-line-strong hover:text-ink"
                aria-label="All open tabs"
                title="Show all open tabs"
              >
                <span>{tabs.length}</span>
                <IconChevronDown size={13} stroke={1.75} aria-hidden />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-2 text-[0.76rem]">
              <p className="m-0 mb-1.5 px-1.5 text-[0.68rem] font-semibold tracking-wider text-ink-muted uppercase">
                Open Sessions ({tabs.length})
              </p>
              <div className="max-h-64 space-y-0.5 overflow-y-auto [scrollbar-width:thin]">
                {tabs.map((tab, index) => {
                  const selected = tab.id === activeTab?.id && sessionViewActive;
                  const isDetached = detachedTabIds.has(tab.id);
                  const rowTitle = displayTitleById.get(tab.id) ?? tab.title;
                  const rowShortcut = index < 9 ? `${modKey}${index + 1}` : null;
                  return (
                    <div
                      key={tab.id}
                      className={cn(
                        "flex items-center justify-between gap-1 rounded-sm px-1.5 py-1 transition-colors",
                        selected
                          ? "bg-fox/12 text-ink"
                          : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                      )}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-left text-inherit"
                        onClick={() => {
                          if (isDetached) onFocusDetachedTab(tab.id);
                          onSelectTab(tab.id);
                        }}
                      >
                        {tab.session.kind === "local" ? (
                          <IconTerminal2
                            size={14}
                            stroke={1.75}
                            className="shrink-0 text-fox"
                          />
                        ) : (
                          <IconPlugConnected
                            size={14}
                            stroke={1.75}
                            className="shrink-0 text-fox"
                          />
                        )}
                        <span className="truncate font-medium">{rowTitle}</span>
                        {isDetached ? (
                          <span className="shrink-0 rounded-full bg-fox/15 px-1.5 text-[9px] font-semibold text-fox">
                            Detached
                          </span>
                        ) : null}
                      </button>
                      {rowShortcut ? (
                        <kbd className="shrink-0 rounded bg-surface-solid px-1 py-0.5 font-mono text-[10px] font-medium text-ink-muted/80">
                          {rowShortcut}
                        </kbd>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="relative size-7 shrink-0 text-ink-muted hover:text-destructive after:absolute after:inset-[-0.2rem] after:content-['']"
                        aria-label={`Close ${rowTitle} from list`}
                        onClick={() => onCloseTab(tab.id)}
                      >
                        <IconX size={12} stroke={1.75} aria-hidden />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
        ) : null}
          </div>
        </div>
      </div>

      {tabs.length > 0 ? (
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
            >
              {isDetached ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-edge/70 bg-surface/40 p-8 text-center">
                  <div className="flex size-12 items-center justify-center rounded-xl bg-fox/10 text-fox">
                    <IconArrowUpRight size={24} stroke={1.75} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-ink">
                      Session Running in Detached Window
                    </h3>
                    <p className="max-w-sm text-xs text-ink-muted">
                      You detached “{tab.title}” to its own native window. You can
                      focus that window or bring it back here.
                    </p>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5 text-xs"
                      onClick={() => onFocusDetachedTab(tab.id)}
                    >
                      <IconArrowUpRight size={14} stroke={1.75} />
                      <span>Bring Window to Front</span>
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      className="gap-1.5 bg-fox text-xs text-white hover:bg-fox-bright"
                      onClick={() => onReattachTab(tab.id)}
                    >
                      <IconArrowBackUp size={14} stroke={1.85} />
                      <span>Re-attach to Main Window</span>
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
                  connectionPrefs={connectionPrefs}
                  appTheme={appTheme}
                />
              )}
            </div>
          );
        })}
        </div>
      ) : null}
    </div>
  );
}
