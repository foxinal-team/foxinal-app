import { type FormEvent, useState } from "react";
import {
  IconBell,
  IconCheck,
  IconPlus,
  IconRefresh,
  IconSparkles,
  IconTrash,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, fieldControlProps } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  compileOutputRuleRegex,
  DEFAULT_OUTPUT_RULES,
  loadOutputRules,
  OUTPUT_RULE_COLORS,
  saveOutputRules,
  type OutputRule,
  type OutputRuleColor,
  type OutputTriggerAction,
} from "@/settings/outputRules";

const COLOR_OPTIONS: OutputRuleColor[] = [
  "red",
  "amber",
  "green",
  "cyan",
  "purple",
];

const ACTION_LABELS: Record<OutputTriggerAction, string> = {
  none: "Highlight only",
  toast: "Toast notification",
  beep: "Beep sound",
  "send-text": "Send text to terminal",
};

type RuleErrors = {
  name?: string;
  pattern?: string;
  actionText?: string;
};

export function OutputRulesSection() {
  const [rules, setRules] = useState<OutputRule[]>(() => loadOutputRules());
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pattern, setPattern] = useState("");
  const [color, setColor] = useState<OutputRuleColor>("cyan");
  const [action, setAction] = useState<OutputTriggerAction>("toast");
  const [actionText, setActionText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [errors, setErrors] = useState<RuleErrors>({});

  const persist = (next: OutputRule[]) => {
    setRules(next);
    saveOutputRules(next);
  };

  const toggleRule = (id: string) => {
    persist(
      rules.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    );
  };

  const updateRuleAction = (id: string, nextAction: OutputTriggerAction) => {
    persist(
      rules.map((r) => (r.id === id ? { ...r, action: nextAction } : r)),
    );
  };

  const deleteRule = (id: string) => {
    persist(rules.filter((r) => r.id !== id));
  };

  const resetDefaults = () => {
    const defaults = DEFAULT_OUTPUT_RULES.map((r) => ({ ...r }));
    persist(defaults);
    toast.success("Output highlight presets reset");
  };

  const resetAddForm = () => {
    setName("");
    setPattern("");
    setActionText("");
    setErrors({});
  };

  const handleAddRule = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmedName = name.trim();
    const trimmedPattern = pattern.trim();
    const next: RuleErrors = {};
    if (!trimmedName) next.name = "Enter a rule name.";
    const compiled = compileOutputRuleRegex(trimmedPattern, caseSensitive);
    if (!trimmedPattern) next.pattern = "Enter a pattern.";
    else if (!compiled.ok) next.pattern = compiled.error;
    if (action === "send-text" && !actionText.trim()) {
      next.actionText = "Enter text to send when triggered.";
    }
    if (next.name || next.pattern || next.actionText) {
      setErrors(next);
      return;
    }

    const newRule: OutputRule = {
      id: `custom-${Date.now().toString(36)}`,
      name: trimmedName,
      pattern: trimmedPattern,
      enabled: true,
      caseSensitive,
      wholeLine: false,
      color,
      action,
      actionText: action === "send-text" ? actionText : undefined,
      builtin: false,
    };

    persist([...rules, newRule]);
    resetAddForm();
    setAdding(false);
    toast.success(`Added rule “${trimmedName}”`);
  };

  return (
    <div className="space-y-2.5 border-t border-line pt-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <IconSparkles
              size={15}
              stroke={1.75}
              className="text-fox"
              aria-hidden
            />
            <Label className="text-[0.78rem] font-semibold">
              Output Highlighting &amp; Triggers
            </Label>
          </div>
          <p className="m-0 mt-0.5 text-[0.71rem] text-ink-muted">
            Changes apply immediately — no Save needed.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[0.72rem] text-ink-muted hover:text-ink"
            onClick={resetDefaults}
            title="Restore built-in highlight presets"
          >
            <IconRefresh size={13} stroke={1.75} aria-hidden />
            <span>Reset</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-[0.72rem]"
            onClick={() => {
              setAdding((v) => !v);
              resetAddForm();
            }}
          >
            <IconPlus size={13} stroke={1.75} aria-hidden />
            <span>{adding ? "Cancel" : "Add rule"}</span>
          </Button>
        </div>
      </div>

      {adding ? (
        <form
          className="flex flex-col gap-3 rounded-[var(--radius-sm)] border border-line bg-[var(--field-bg)] p-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 duration-150"
          onSubmit={handleAddRule}
          noValidate
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name" htmlFor="output-rule-name" error={errors.name}>
              <Input
                id="output-rule-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="Deploy Done"
                autoComplete="off"
                className="h-8 text-[0.78rem]"
                {...fieldControlProps("output-rule-name", errors.name)}
              />
            </Field>
            <Field
              label="Pattern"
              htmlFor="output-rule-pattern"
              error={errors.pattern}
              helpTitle="Output pattern"
              help={
                <p>
                  Regular expression matched against new terminal output. When
                  it matches, Foxinal highlights the line and can run the chosen
                  action (for example a toast or sound).
                </p>
              }
            >
              <Input
                id="output-rule-pattern"
                value={pattern}
                onChange={(e) => {
                  setPattern(e.target.value);
                  if (errors.pattern) {
                    setErrors((prev) => ({ ...prev, pattern: undefined }));
                  }
                }}
                placeholder="Deploy succeeded"
                spellCheck={false}
                autoComplete="off"
                className="h-8 font-mono text-[0.75rem]"
                {...fieldControlProps("output-rule-pattern", errors.pattern)}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label="Highlight color"
            >
              <span className="text-[0.72rem] text-ink-muted">Color</span>
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${OUTPUT_RULE_COLORS[c].label}`}
                  className={cn(
                    "size-5 cursor-pointer rounded-full border transition-transform",
                    color === c
                      ? "scale-110 border-ink ring-2 ring-fox/40"
                      : "border-transparent opacity-75 hover:opacity-100",
                  )}
                  style={{ backgroundColor: OUTPUT_RULE_COLORS[c].swatch }}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-[0.72rem] text-ink-muted">
                <Checkbox
                  checked={caseSensitive}
                  onCheckedChange={(checked) => setCaseSensitive(Boolean(checked))}
                />
                Case sensitive
              </label>

              <Select
                value={action}
                onValueChange={(v) => setAction(v as OutputTriggerAction)}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Trigger action"
                  className="h-7 text-[0.72rem]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ACTION_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k} className="text-[0.74rem]">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {action === "send-text" ? (
            <Field
              label="Text to send"
              htmlFor="output-rule-text"
              error={errors.actionText}
            >
              <Input
                id="output-rule-text"
                value={actionText}
                onChange={(e) => {
                  setActionText(e.target.value);
                  if (errors.actionText) {
                    setErrors((prev) => ({ ...prev, actionText: undefined }));
                  }
                }}
                placeholder="Text to send (use \\n for Enter)"
                className="h-8 font-mono text-[0.75rem]"
                {...fieldControlProps("output-rule-text", errors.actionText)}
              />
            </Field>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" size="sm" className="h-7 px-3 text-[0.74rem]">
              <IconCheck size={13} stroke={1.75} aria-hidden />
              <span>Save rule</span>
            </Button>
          </div>
        </form>
      ) : null}

      <div className="space-y-1">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-line/70 bg-surface/50 px-2.5 py-1.5"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Switch
                size="sm"
                checked={rule.enabled}
                onCheckedChange={() => toggleRule(rule.id)}
                aria-label={`Toggle ${rule.name}`}
              />
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: OUTPUT_RULE_COLORS[rule.color].swatch }}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-[0.76rem] font-medium text-ink">
                {rule.name}
              </span>
              <code className="hidden max-w-[140px] truncate rounded bg-[var(--field-bg)] px-1.5 py-0.5 text-[0.68rem] text-ink-muted sm:inline">
                {rule.pattern}
              </code>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Select
                value={rule.action}
                onValueChange={(v) =>
                  updateRuleAction(rule.id, v as OutputTriggerAction)
                }
              >
                <SelectTrigger
                  size="sm"
                  aria-label={`Action for ${rule.name}`}
                  className="h-6 px-2 text-[0.68rem] text-ink-muted"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none" className="text-[0.72rem]">
                    Highlight
                  </SelectItem>
                  <SelectItem value="toast" className="text-[0.72rem]">
                    Toast
                  </SelectItem>
                  <SelectItem value="beep" className="text-[0.72rem]">
                    Beep
                  </SelectItem>
                  <SelectItem value="send-text" className="text-[0.72rem]">
                    Send text
                  </SelectItem>
                </SelectContent>
              </Select>

              {rule.action !== "none" ? (
                <IconBell
                  size={13}
                  stroke={1.75}
                  className="text-fox"
                  aria-hidden
                />
              ) : null}

              {!rule.builtin ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="size-6 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={`Delete ${rule.name}`}
                  onClick={() => deleteRule(rule.id)}
                >
                  <IconTrash size={13} stroke={1.75} aria-hidden />
                </Button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
