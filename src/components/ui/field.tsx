import * as React from "react";

import { FieldHelp } from "@/components/field-help";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type FieldContextValue = {
  htmlFor?: string;
  error?: string;
  errorId?: string;
  hintId?: string;
};

const FieldContext = React.createContext<FieldContextValue | null>(null);

/** Vertical rhythm between stacked fields in a dialog form (≈16pt). */
const FORM_STACK_CLASS = "flex min-w-0 flex-col gap-4";

function fieldErrorId(htmlFor?: string) {
  return htmlFor ? `${htmlFor}-error` : undefined;
}

function fieldHintId(htmlFor?: string) {
  return htmlFor ? `${htmlFor}-hint` : undefined;
}

function FieldError({
  id,
  children,
  className,
}: {
  id?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  if (!children) return null;
  return (
    <p
      id={id}
      role="alert"
      data-slot="field-error"
      className={cn(
        "m-0 text-[0.75rem] font-medium leading-snug text-destructive",
        className,
      )}
    >
      {children}
    </p>
  );
}

function FieldHint({
  id,
  children,
  className,
}: {
  id?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  if (!children) return null;
  return (
    <div
      id={id}
      data-slot="field-hint"
      className={cn(
        "m-0 text-[0.72rem] leading-snug text-ink-muted",
        className,
      )}
    >
      {children}
    </div>
  );
}

function fieldHelpLabel(
  helpLabel: string | undefined,
  label: React.ReactNode | undefined,
) {
  if (helpLabel) return helpLabel;
  if (typeof label === "string" && label.trim()) return `About ${label}`;
  return "About this field";
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  help,
  helpLabel,
  helpTitle,
  labelEnd,
  className,
  labelClassName,
  children,
}: {
  label?: React.ReactNode;
  htmlFor?: string;
  error?: string;
  /** Secondary caption under the control (Apple secondary label). Hidden while an error is shown. */
  hint?: React.ReactNode;
  /** Longer explanation shown in a ? popover next to the label. */
  help?: React.ReactNode;
  helpLabel?: string;
  helpTitle?: React.ReactNode;
  labelEnd?: React.ReactNode;
  className?: string;
  labelClassName?: string;
  children: React.ReactNode;
}) {
  const errorId = fieldErrorId(htmlFor);
  const hintId = fieldHintId(htmlFor);
  const showLabel = label != null || labelEnd != null || help != null;
  const showHint = !error && hint != null;
  return (
    <FieldContext.Provider
      value={{
        htmlFor,
        error,
        errorId,
        hintId: showHint ? hintId : undefined,
      }}
    >
      <div
        data-slot="field"
        data-invalid={error ? true : undefined}
        className={cn("flex min-w-0 flex-col gap-1.5", className)}
      >
        {showLabel ? (
          <div className="flex min-w-0 items-center justify-between gap-2">
            {label != null || help != null ? (
              <div className="flex min-w-0 items-center gap-1">
                {label != null ? (
                  <Label
                    htmlFor={htmlFor}
                    className={cn(
                      "text-[0.8125rem] font-medium text-ink",
                      labelClassName,
                    )}
                  >
                    {label}
                  </Label>
                ) : null}
                {help != null ? (
                  <FieldHelp
                    label={fieldHelpLabel(helpLabel, label)}
                    title={helpTitle}
                  >
                    {help}
                  </FieldHelp>
                ) : null}
              </div>
            ) : (
              <span />
            )}
            {labelEnd}
          </div>
        ) : null}
        {children}
        {error ? (
          <FieldError id={errorId}>{error}</FieldError>
        ) : (
          <FieldHint id={hintId}>{hint}</FieldHint>
        )}
      </div>
    </FieldContext.Provider>
  );
}

function FieldGroup({
  legend,
  error,
  hint,
  help,
  helpLabel,
  helpTitle,
  htmlFor,
  className,
  children,
}: {
  legend?: React.ReactNode;
  error?: string;
  hint?: React.ReactNode;
  help?: React.ReactNode;
  helpLabel?: string;
  helpTitle?: React.ReactNode;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const errorId = fieldErrorId(htmlFor);
  const hintId = fieldHintId(htmlFor);
  return (
    <div
      data-slot="field-group"
      data-invalid={error ? true : undefined}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      {legend != null || help != null ? (
        <div className="flex min-w-0 items-center gap-1">
          {legend != null ? (
            <div className="text-[0.8125rem] font-medium text-ink">{legend}</div>
          ) : null}
          {help != null ? (
            <FieldHelp
              label={fieldHelpLabel(helpLabel, legend)}
              title={helpTitle}
            >
              {help}
            </FieldHelp>
          ) : null}
        </div>
      ) : null}
      {children}
      {error ? (
        <FieldError id={errorId}>{error}</FieldError>
      ) : (
        <FieldHint id={hintId}>{hint}</FieldHint>
      )}
    </div>
  );
}

function mergeDescribedBy(
  existing: string | undefined,
  extra: string | undefined,
) {
  if (!existing) return extra;
  if (!extra || existing.split(/\s+/).includes(extra)) return existing;
  return `${existing} ${extra}`;
}

function useFieldControl<
  T extends {
    id?: string;
    "aria-invalid"?: React.AriaAttributes["aria-invalid"];
    "aria-describedby"?: string;
  },
>(props: T): T {
  const field = React.useContext(FieldContext);
  if (!field) return props;
  const invalid = props["aria-invalid"] ?? (field.error ? true : undefined);
  const describedBy = mergeDescribedBy(
    mergeDescribedBy(
      props["aria-describedby"],
      field.error ? field.errorId : undefined,
    ),
    !field.error ? field.hintId : undefined,
  );
  return {
    ...props,
    id: props.id ?? field.htmlFor,
    "aria-invalid": invalid,
    "aria-describedby": describedBy,
  };
}

function fieldControlProps(
  htmlFor: string,
  error?: string,
  options?: { hint?: boolean },
) {
  const describedBy = error
    ? fieldErrorId(htmlFor)
    : options?.hint
      ? fieldHintId(htmlFor)
      : undefined;
  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  } as const;
}

export {
  Field,
  FieldError,
  FieldGroup,
  FieldHint,
  FORM_STACK_CLASS,
  fieldControlProps,
  fieldErrorId,
  fieldHintId,
  useFieldControl,
};
