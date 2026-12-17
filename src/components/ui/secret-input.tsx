import { IconEye, IconEyeOff } from "@tabler/icons-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type SecretInputProps = Omit<React.ComponentProps<"input">, "type"> & {
  /** Extra classes for the outer relative wrapper. */
  wrapperClassName?: string;
};

function SecretToggle({
  visible,
  onToggle,
  disabled,
  className,
}: {
  visible: boolean;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(
        "z-10 shrink-0 border-0 bg-transparent text-ink-muted shadow-none",
        "hover:bg-foreground/5 hover:text-ink active:!translate-y-0",
        className,
      )}
      disabled={disabled}
      aria-label={visible ? "Hide secret" : "Show secret"}
      aria-pressed={visible}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
    >
      {visible ? (
        <IconEyeOff size={18} stroke={1.75} aria-hidden />
      ) : (
        <IconEye size={18} stroke={1.75} aria-hidden />
      )}
    </Button>
  );
}

function SecretInput({
  className,
  wrapperClassName,
  disabled,
  ...props
}: SecretInputProps) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className={cn("relative min-w-0 max-w-full", wrapperClassName)}>
      <Input
        type={visible ? "text" : "password"}
        disabled={disabled}
        className={cn("min-w-0 max-w-full pr-10", className)}
        {...props}
      />
      <div className="pointer-events-none absolute inset-y-0 right-1 z-10 flex items-center">
        <SecretToggle
          visible={visible}
          disabled={disabled}
          onToggle={() => setVisible((v) => !v)}
          className="pointer-events-auto"
        />
      </div>
    </div>
  );
}

type SecretTextareaProps = React.ComponentProps<"textarea"> & {
  wrapperClassName?: string;
};

const SecretTextarea = React.forwardRef<
  HTMLTextAreaElement,
  SecretTextareaProps
>(function SecretTextarea(
  { className, wrapperClassName, disabled, style, ...props },
  ref,
) {
  const [visible, setVisible] = React.useState(false);

  return (
    <div className={cn("relative min-w-0 max-w-full", wrapperClassName)}>
      <Textarea
        ref={ref}
        disabled={disabled}
        spellCheck={false}
        {...props}
        className={cn("min-w-0 max-w-full pr-10", className)}
        style={{
          ...style,
          ...(visible
            ? undefined
            : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)),
        }}
      />
      <div className="pointer-events-none absolute top-1.5 right-1 z-10">
        <SecretToggle
          visible={visible}
          disabled={disabled}
          onToggle={() => setVisible((v) => !v)}
          className="pointer-events-auto"
        />
      </div>
    </div>
  );
});

export { SecretInput, SecretTextarea, SecretToggle };
