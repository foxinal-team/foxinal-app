import {
  IconCheck,
  IconDeviceDesktop,
  IconMoon,
  IconSun,
} from "@tabler/icons-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { Theme } from "@/hooks/useTheme";
import { themeLabel } from "@/hooks/useTheme";
import { cn } from "@/lib/utils";

type ThemeToggleProps = {
  theme: string;
  label?: string;
  /** @deprecated Prefer onSelectTheme — kept for tests / call sites that only cycle. */
  onCycle?: () => void;
  onSelectTheme?: (theme: Theme) => void;
  className?: string;
};

const THEME_OPTIONS: Theme[] = ["light", "dark", "system"];

function ThemeIcon({ theme, size = 18 }: { theme: string; size?: number }) {
  const props = { size, stroke: 1.75, "aria-hidden": true as const };
  if (theme === "dark") return <IconMoon {...props} />;
  if (theme === "system") return <IconDeviceDesktop {...props} />;
  return <IconSun {...props} />;
}

export function ThemeToggle({
  theme,
  label = theme,
  onCycle,
  onSelectTheme,
  className,
}: ThemeToggleProps) {
  const [open, setOpen] = useState(false);

  if (!onSelectTheme) {
    return (
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={onCycle}
        aria-label={`Theme: ${label}`}
        title={`Theme: ${label}`}
        className={cn(
          "size-[var(--control-h)] bg-[var(--toggle-bg)] backdrop-blur-[var(--blur-sm)] shrink-0",
          className,
        )}
      >
        <ThemeIcon theme={theme} />
      </Button>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Theme: ${label}`}
          title={`Theme: ${label}`}
          className={cn(
            "size-[var(--control-h)] bg-[var(--toggle-bg)] backdrop-blur-[var(--blur-sm)] shrink-0",
            className,
          )}
        >
          <ThemeIcon theme={theme} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 p-1.5">
        <div className="flex flex-col gap-0.5" role="menu" aria-label="Appearance">
          {THEME_OPTIONS.map((option) => {
            const selected = theme === option;
            return (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-[0.8125rem] font-medium text-ink transition-colors",
                  selected ? "bg-fox/12" : "hover:bg-surface-hover",
                )}
                onClick={() => {
                  onSelectTheme(option);
                  setOpen(false);
                }}
              >
                <ThemeIcon theme={option} size={16} />
                <span className="flex-1">{themeLabel(option)}</span>
                {selected ? (
                  <IconCheck size={14} stroke={1.75} className="text-fox" aria-hidden />
                ) : (
                  <span className="size-3.5" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
