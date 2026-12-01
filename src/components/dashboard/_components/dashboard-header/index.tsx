import {
  IconFolders,
  IconFolderShare,
  IconKeyboard,
  IconLogout,
  IconSearch,
  IconSettings,
  IconTerminal2,
} from "@tabler/icons-react";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { isApplePlatform } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import type { SessionTab } from "@/lib/sessions";

export type DashboardView = "dashboard" | "session" | "sftp";

type DashboardHeaderProps = {
  view: DashboardView;
  activeTab: SessionTab | null;
  theme: string;
  themeLabel: string;
  securityEnabled: boolean;
  onSelectView: (view: DashboardView) => void;
  onOpenLocalTerminal: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
  onLock: () => void;
};

const iconProps = { size: 18, stroke: 1.75 } as const;

export function DashboardHeader({
  view,
  activeTab,
  theme,
  themeLabel,
  securityEnabled,
  onSelectView,
  onOpenLocalTerminal,
  onOpenCommandPalette,
  onOpenSettings,
  onCycleTheme,
  onLock,
}: DashboardHeaderProps) {
  const isLocalActive = view === "session" && activeTab?.session.kind === "local";

  return (
    <header className="sticky top-0 z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line/70 bg-bg/70 pb-3 backdrop-blur-md motion-safe:animate-panel-rise xl:grid xl:grid-cols-[1fr_minmax(14rem,22rem)_1fr] xl:gap-4">
      <div className="flex w-full shrink-0 items-center justify-start gap-3 sm:w-auto sm:gap-4 xl:justify-self-start">
        <p className="m-0 inline-flex shrink-0 items-center gap-2 font-(family-name:--font-brand) text-xl font-bold tracking-tight text-ink">
          <BrandMark className="size-[1.65rem] shrink-0 rounded-[22%]" />
          <span className="hidden sm:inline">foxinal</span>
        </p>
        <nav
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 backdrop-blur-[var(--blur-sm)]"
          aria-label="Primary"
        >
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "h-auto gap-1.5 rounded-sm px-2 py-1.5 text-[0.78rem] font-semibold shadow-none sm:px-3 sm:text-[0.8125rem]",
              view === "dashboard"
                ? "bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/12"
                : "text-ink-muted hover:bg-foreground/5 hover:text-ink",
            )}
            aria-current={view === "dashboard" ? "page" : undefined}
            onClick={() => onSelectView("dashboard")}
          >
            <IconFolders {...iconProps} aria-hidden />
            <span>Connections</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "h-auto gap-1.5 rounded-sm px-2 py-1.5 text-[0.78rem] font-semibold shadow-none sm:px-3 sm:text-[0.8125rem]",
              view === "sftp"
                ? "bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/12"
                : "text-ink-muted hover:bg-foreground/5 hover:text-ink",
            )}
            aria-current={view === "sftp" ? "page" : undefined}
            onClick={() => onSelectView("sftp")}
          >
            <IconFolderShare {...iconProps} aria-hidden />
            <span>SFTP</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "h-auto gap-1.5 rounded-sm px-2 py-1.5 text-[0.78rem] font-semibold shadow-none sm:px-3 sm:text-[0.8125rem]",
              isLocalActive
                ? "bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/12"
                : "text-ink-muted hover:bg-foreground/5 hover:text-ink",
            )}
            aria-current={isLocalActive ? "page" : undefined}
            onClick={onOpenLocalTerminal}
          >
            <IconTerminal2 {...iconProps} aria-hidden />
            <span>Local</span>
          </Button>
        </nav>
      </div>

      <div className="order-2 flex min-w-0 flex-1 items-center sm:order-3 sm:w-full sm:basis-full lg:order-2 lg:w-auto lg:min-w-[12rem] lg:max-w-sm lg:flex-1 lg:basis-auto xl:w-full xl:max-w-none xl:justify-self-center">
        <Button
          type="button"
          variant="outline"
          className="group h-[var(--control-h)] w-full justify-between gap-2 rounded-md border-line bg-[var(--field-bg)] px-3 text-xs text-ink-muted shadow-none hover:border-fox/40 hover:bg-surface hover:text-ink transition-[color,background-color,border-color,box-shadow] duration-150 ease-[var(--ease-fox)]"
          aria-label="Command Palette"
          title="Command Palette (Cmd+K)"
          onClick={onOpenCommandPalette}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <IconSearch
              size={15}
              stroke={1.75}
              className="shrink-0 text-ink-muted group-hover:text-fox transition-colors"
              aria-hidden
            />
            <span className="truncate text-[0.78rem] text-ink-muted group-hover:text-ink">
              Search or jump to…
            </span>
          </span>
          <kbd className="hidden shrink-0 rounded border border-line bg-background/80 px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold text-foreground/75 transition-colors group-hover:border-fox/30 group-hover:text-ink sm:inline-flex">
            {typeof navigator !== "undefined" &&
            /mac|iphone|ipad|ipod/i.test(navigator.platform)
              ? "⌘K"
              : "Ctrl K"}
          </kbd>
        </Button>
      </div>

      <div className="order-3 flex shrink-0 items-center gap-1.5 sm:order-2 sm:ml-auto sm:gap-2 lg:order-3 lg:ml-0 xl:justify-self-end">
        <ThemeToggle
          theme={theme}
          label={themeLabel}
          onCycle={onCycleTheme}
          className=""
        />
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-[var(--control-h)] bg-[var(--toggle-bg)]"
              aria-label="Shortcuts & guide"
              title="Shortcuts & Quick Guide"
            >
              <IconKeyboard {...iconProps} aria-hidden />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-3.5 text-[0.75rem]">
            <div className="space-y-3">
              <div>
                <p className="m-0 mb-1.5 text-[0.68rem] font-semibold tracking-wider text-ink-muted uppercase">
                  Shortcuts
                </p>
                <ul className="m-0 list-none space-y-1.5 p-0">
                  {[
                    ["Command Palette", isApplePlatform() ? "⌘K" : "Ctrl+K"],
                    [
                      "Switch session tabs",
                      isApplePlatform() ? "⌘1–9" : "Alt+1–9",
                    ],
                    [
                      "Close pane / tab",
                      isApplePlatform() ? "⌘W" : "Ctrl+Shift+W",
                    ],
                    [
                      "Switch split panes",
                      isApplePlatform() ? "⌘⌥← / →" : "Ctrl+Shift+←/→",
                    ],
                  ].map(([label, shortcut]) => (
                    <li
                      key={label}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="text-ink-muted">{label}</span>
                      <kbd className="shrink-0 rounded border border-line bg-[var(--field-bg)] px-1.5 py-0.5 font-mono text-[0.67rem] font-medium text-ink">
                        {shortcut}
                      </kbd>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-line/70 pt-2.5">
                <p className="m-0 mb-1.5 text-[0.68rem] font-semibold tracking-wider text-ink-muted uppercase">
                  Mouse &amp; Editor
                </p>
                <ul className="m-0 list-none space-y-1.5 p-0">
                  {[
                    ["Open / connect", "Double-click"],
                    ["Host & folder menu", "Right-click"],
                    ["Move / SFTP copy", "Drag"],
                    [
                      "Open terminal file",
                      isApplePlatform() ? "⌘ + Click" : "Ctrl + Click",
                    ],
                  ].map(([label, shortcut]) => (
                    <li
                      key={label}
                      className="flex items-center justify-between gap-3"
                    >
                      <span className="text-ink-muted">{label}</span>
                      <kbd className="shrink-0 rounded border border-line bg-[var(--field-bg)] px-1.5 py-0.5 font-mono text-[0.67rem] font-medium text-ink">
                        {shortcut}
                      </kbd>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </PopoverContent>
        </Popover>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-[var(--control-h)] bg-[var(--toggle-bg)]"
          aria-label="Settings"
          title="Settings"
          onClick={onOpenSettings}
        >
          <IconSettings {...iconProps} aria-hidden />
        </Button>
        {securityEnabled ? (
          <Button
            type="button"
            variant="outline"
            className="h-[var(--control-h)] gap-1.5 bg-[var(--toggle-bg)] px-3.5 text-ink-muted"
            onClick={onLock}
            aria-label="Lock Foxinal"
            title="Lock Foxinal"
          >
            <IconLogout {...iconProps} aria-hidden />
            <span>Lock</span>
          </Button>
        ) : null}
      </div>
    </header>
  );
}
