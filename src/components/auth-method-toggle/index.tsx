import { IconKey, IconLock } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import type { HostAuthMethod } from "@/inventory/types";
import { cn } from "@/lib/utils";

type AuthMethodToggleProps = {
  value: HostAuthMethod;
  onChange: (value: HostAuthMethod) => void;
  disabled?: boolean;
  /** Accessible name for the segmented control group. */
  "aria-label"?: string;
};

/**
 * Segmented control for password vs SSH key (Apple HIG: closely related
 * mutually exclusive options that change one object).
 */
export function AuthMethodToggle({
  value,
  onChange,
  disabled,
  "aria-label": ariaLabel = "Authentication method",
}: AuthMethodToggleProps) {
  return (
    <div
      className="flex gap-1 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] p-0.5"
      role="group"
      aria-label={ariaLabel}
    >
      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        aria-pressed={value === "password"}
        className={cn(
          "h-auto flex-1 gap-1.5 rounded-[calc(var(--radius-sm)-0.1rem)] border px-2.5 py-2 text-[0.8125rem] font-medium shadow-none",
          value === "password"
            ? "border-fox/35 bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/15"
            : "border-transparent text-ink-muted hover:text-ink",
        )}
        onClick={() => onChange("password")}
      >
        <IconLock size={16} stroke={1.75} aria-hidden />
        Password
      </Button>
      <Button
        type="button"
        variant="ghost"
        disabled={disabled}
        aria-pressed={value === "key"}
        className={cn(
          "h-auto flex-1 gap-1.5 rounded-[calc(var(--radius-sm)-0.1rem)] border px-2.5 py-2 text-[0.8125rem] font-medium shadow-none",
          value === "key"
            ? "border-fox/35 bg-fox/12 text-ink shadow-(--shadow-sm) hover:bg-fox/15"
            : "border-transparent text-ink-muted hover:text-ink",
        )}
        onClick={() => onChange("key")}
      >
        <IconKey size={16} stroke={1.75} aria-hidden />
        SSH key
      </Button>
    </div>
  );
}
