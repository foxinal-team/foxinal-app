import {
  IconArrowsExchange,
  IconFolders,
  IconFolderShare,
  IconKey,
  IconKeyboard,
  IconLock,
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
import type { Theme } from "@/hooks/useTheme";
import { isApplePlatform } from "@/lib/shortcuts";
import { cn, isTauriRuntime } from "@/lib/utils";
import type { SessionTab } from "@/lib/sessions";

export type DashboardView = "dashboard" | "session" | "sftp" | "tunnels" | "keys";

type DashboardHeaderProps = {
  view: DashboardView;
  activeTab: SessionTab | null;
  theme: string;
  themeLabel: string;
  securityEnabled: boolean;
  onSelectView: (view: DashboardView) => void;
  onOpenLocalTerminal: () => void;
  onOpenSftpForHost?: () => void;
  onOpenSshForHost?: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
  onSelectTheme?: (theme: Theme) => void;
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
  onOpenSftpForHost,
  onOpenSshForHost,
  onOpenCommandPalette,
  onOpenSettings,
  onCycleTheme,
  onSelectTheme,
  onLock,
}: DashboardHeaderProps) {
  const isLocalActive = view === "session" && activeTab?.session.kind === "local";
  const mod = isApplePlatform() ? "⌘" : "Ctrl+";
  /** Overlay titlebar traffic lights only exist in the macOS Tauri shell. */
  const needsTrafficLightInset = isApplePlatform() && isTauriRuntime();

  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line/60 bg-[var(--header-bg)] px-[clamp(1rem,3vw,2rem)] pb-3 backdrop-blur-[20px] motion-safe:animate-panel-rise",
        /* Below traffic lights on macOS overlay — same left inset as page body */
        needsTrafficLightInset ? "pt-11" : "pt-[clamp(0.85rem,2vw,1.25rem)]",
        /* Single-row chrome only when there’s room for brand + nav + search + actions */
        "xl:grid xl:grid-cols-[auto_minmax(14rem,1fr)_auto] xl:items-center xl:gap-4",
      )}
      data-tauri-drag-region
    >
      <div
        className="flex min-w-0 items-center justify-start gap-2 sm:gap-3 xl:justify-self-start"
        data-tauri-drag-region
      >
        <p
          className="m-0 inline-flex shrink-0 items-center gap-2 font-(family-name:--font-brand) text-xl font-bold tracking-tight text-ink"
          data-tauri-drag-region
        >
          <BrandMark className="size-[1.65rem] shrink-0 rounded-[22%] pointer-events-none" />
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
            <span className="max-[420px]:sr-only">Connections</span>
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
            <span className="max-[420px]:sr-only">SFTP</span>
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
            <span className="max-[420px]:sr-only">Local</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "h-auto gap-1.5 rounded-sm px-2 py-1.5 text-[0.78rem] font-semibold shadow-none sm:px-3 sm:text-[0.8125rem]",
              view === "tunnels"
                ? "bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/12"
                : "text-ink-muted hover:bg-foreground/5 hover:text-ink",
            )}
            aria-current={view === "tunnels" ? "page" : undefined}
            onClick={() => onSelectView("tunnels")}
          >
            <IconArrowsExchange {...iconProps} aria-hidden />
            <span className="max-[420px]:sr-only">Tunnels</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "h-auto gap-1.5 rounded-sm px-2 py-1.5 text-[0.78rem] font-semibold shadow-none sm:px-3 sm:text-[0.8125rem]",
              view === "keys"
                ? "bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/12"
                : "text-ink-muted hover:bg-foreground/5 hover:text-ink",
            )}
            aria-current={view === "keys" ? "page" : undefined}
            onClick={() => onSelectView("keys")}
          >
            <IconKey {...iconProps} aria-hidden />
            <span className="max-[420px]:sr-only">Keys</span>
          </Button>
        </nav>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2 xl:order-3 xl:ml-0 xl:justify-self-end">
        {view === "session" && activeTab?.session.kind === "ssh" && onOpenSftpForHost ? (
          <Button type="button" variant="outline" size="sm" onClick={onOpenSftpForHost}>
            SFTP
          </Button>
        ) : null}
        {view === "sftp" && onOpenSshForHost ? (
          <Button type="button" variant="outline" size="sm" onClick={onOpenSshForHost}>
            SSH
          </Button>
        ) : null}
        <ThemeToggle
          theme={theme}
          label={themeLabel}
          onCycle={onCycleTheme}
          onSelectTheme={onSelectTheme}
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
                <p className="m-0 mb-1.5 text-[0.72rem] font-semibold tracking-wide text-ink-muted">
                  Shortcuts
                </p>
                <ul className="m-0 list-none space-y-1.5 p-0">
                  {[
                    ["Command Palette", `${mod}K`],
                    ["Settings", `${mod},`],
                    ["New local tab", `${mod}T`],
                    ["Find in folder", `${mod}F`],
                    ...(securityEnabled
                      ? [["Lock Foxinal", `${mod}L`] as const]
                      : []),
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
                <p className="m-0 mb-1.5 text-[0.72rem] font-semibold tracking-wide text-ink-muted">
                  Mouse &amp; Editor
                </p>
                <ul className="m-0 list-none space-y-1.5 p-0">
                  {[
                    ["Open / connect", "Double-click / Enter"],
                    ["Host & folder menu", "Right-click"],
                    ["Move / SFTP copy", "Drag"],
                    [
                      "Open terminal file",
                      isApplePlatform() ? "⌘ + Click" : "Ctrl + Click",
                    ],
                    [
                      "Find in editor",
                      isApplePlatform() ? "⌘F" : "Ctrl+F",
                    ],
                    [
                      "Save editor file",
                      isApplePlatform() ? "⌘S" : "Ctrl+S",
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
          title={`Settings (${mod},)`}
          onClick={onOpenSettings}
        >
          <IconSettings {...iconProps} aria-hidden />
        </Button>
        {securityEnabled ? (
          <Button
            type="button"
            variant="outline"
            className="h-[var(--control-h)] gap-1.5 bg-[var(--toggle-bg)] px-2.5 text-ink-muted xl:px-3.5"
            onClick={onLock}
            aria-label="Lock Foxinal"
            title={`Lock Foxinal (${mod}L)`}
          >
            <IconLock {...iconProps} aria-hidden />
            <span className="hidden xl:inline">Lock</span>
          </Button>
        ) : null}
      </div>

      {/* Full-width until xl so mid breakpoints don’t jam search beside nav + chrome */}
      <div className="order-last w-full basis-full xl:order-2 xl:w-full xl:min-w-0 xl:max-w-xl xl:justify-self-center">
        <Button
          type="button"
          variant="outline"
          className="group h-[var(--control-h)] w-full justify-between gap-2 rounded-md border-line bg-[var(--field-bg)] px-3 text-xs text-ink-muted shadow-none transition-[color,background-color,border-color,box-shadow] duration-150 ease-[var(--ease-fox)] hover:border-fox/40 hover:bg-surface hover:text-ink"
          aria-label="Command Palette"
          title={`Command Palette (${mod}K)`}
          onClick={onOpenCommandPalette}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            <IconSearch
              size={15}
              stroke={1.75}
              className="shrink-0 text-ink-muted transition-colors group-hover:text-fox"
              aria-hidden
            />
            <span className="truncate text-[0.78rem] text-ink-muted group-hover:text-ink">
              Search or jump to…
            </span>
          </span>
          <kbd className="hidden shrink-0 rounded border border-line bg-background/80 px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold text-foreground/75 transition-colors group-hover:border-fox/30 group-hover:text-ink sm:inline-flex">
            {isApplePlatform() ? "⌘K" : "Ctrl K"}
          </kbd>
        </Button>
      </div>
    </header>
  );
}
