import {
  IconDeviceDesktop,
  IconFolders,
  IconFolderShare,
  IconLogout,
  IconSearch,
  IconSettings,
  IconTerminal2,
} from "@tabler/icons-react";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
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
  const displayName = "Local";
  const isLocalActive = view === "session" && activeTab?.session.kind === "local";

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-line pb-3 motion-safe:animate-panel-rise">
      <div className="flex min-w-0 items-center gap-5">
        <p className="m-0 inline-flex items-center gap-2 font-(family-name:--font-brand) text-xl font-bold tracking-tight text-ink">
          <BrandMark className="size-[1.65rem] shrink-0 rounded-[22%]" />
          <span>foxinal</span>
        </p>
        <nav
          className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 backdrop-blur-[var(--blur-sm)]"
          aria-label="Primary"
        >
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "h-auto gap-1.5 rounded-sm px-3 py-1.5 text-[0.8125rem] font-semibold shadow-none",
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
              "h-auto gap-1.5 rounded-sm px-3 py-1.5 text-[0.8125rem] font-semibold shadow-none",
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
              "h-auto gap-1.5 rounded-sm px-3 py-1.5 text-[0.8125rem] font-semibold shadow-none",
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

      <div className="order-last sm:order-none flex w-full sm:w-auto flex-1 max-w-sm items-center">
        <Button
          type="button"
          variant="outline"
          className="group h-[var(--control-h)] w-full justify-between gap-2 rounded-md border-line bg-[var(--field-bg)] px-3 text-xs text-ink-muted shadow-none hover:border-fox/40 hover:bg-surface hover:text-ink transition-all"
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
          <kbd className="shrink-0 rounded border border-line bg-background/80 px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold text-foreground/75 group-hover:border-fox/30 group-hover:text-ink transition-colors">
            {typeof navigator !== "undefined" &&
            /mac|iphone|ipad|ipod/i.test(navigator.platform)
              ? "⌘K"
              : "Ctrl K"}
          </kbd>
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ThemeToggle
          theme={theme}
          label={themeLabel}
          onCycle={onCycleTheme}
          className=""
        />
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
        <span
          className="inline-flex h-[var(--control-h)] max-w-40 items-center gap-1.5 overflow-hidden rounded-full border border-line bg-surface/70 px-3 text-xs font-medium text-ellipsis whitespace-nowrap text-ink-muted"
          title="Local mode — data stays on this device"
        >
          <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden />
          <IconDeviceDesktop size={15} stroke={1.75} aria-hidden />
          <span>{displayName}</span>
        </span>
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
