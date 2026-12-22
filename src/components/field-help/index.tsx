"use client";

import { IconHelp } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type FieldHelpProps = {
  /** Accessible name for the trigger button, e.g. "About tunnel type". */
  label: string;
  title?: ReactNode;
  children: ReactNode;
  align?: "start" | "center" | "end";
  side?: "top" | "right" | "bottom" | "left";
  className?: string;
  contentClassName?: string;
};

export function FieldHelp({
  label,
  title,
  children,
  align = "start",
  side = "top",
  className,
  contentClassName,
}: FieldHelpProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className={cn(
            "size-5 shrink-0 rounded-full text-ink-muted hover:bg-foreground/6 hover:text-ink",
            className,
          )}
          aria-label={label}
          title={label}
        >
          <IconHelp size={13} stroke={1.75} aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={align}
        side={side}
        sideOffset={6}
        className={cn(
          "w-[min(18rem,calc(100vw-2rem))] space-y-1.5 p-3",
          contentClassName,
        )}
      >
        {title != null ? (
          <p className="m-0 text-[0.8rem] font-semibold text-ink">{title}</p>
        ) : null}
        <div className="space-y-1.5 text-[0.75rem] leading-snug text-ink-muted [&_p]:m-0 [&_strong]:font-semibold [&_strong]:text-ink">
          {children}
        </div>
      </PopoverContent>
    </Popover>
  );
}
