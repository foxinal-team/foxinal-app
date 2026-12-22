import * as React from "react"

import { useFieldControl } from "@/components/ui/field"
import { cn } from "@/lib/utils"

function Input({ className, type, ref, ...props }: React.ComponentProps<"input">) {
  const fieldProps = useFieldControl(props)
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-[var(--control-h)] w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--field-bg)] px-3 py-2 text-base font-medium text-foreground transition-colors outline-none",
        "file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
        "placeholder:text-[var(--placeholder)]",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-[var(--ring)]",
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20",
        "md:text-sm",
        className
      )}
      ref={ref}
      {...fieldProps}
    />
  )
}

export { Input }
