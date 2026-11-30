export type OutputRuleColor = "red" | "amber" | "green" | "cyan" | "purple";

export type OutputTriggerAction = "none" | "toast" | "beep" | "send-text";

export type OutputRule = {
  id: string;
  name: string;
  pattern: string;
  enabled: boolean;
  caseSensitive?: boolean;
  wholeLine?: boolean;
  color: OutputRuleColor;
  action: OutputTriggerAction;
  actionText?: string;
  builtin?: boolean;
};

export const OUTPUT_RULES_STORAGE_KEY = "foxinal-terminal-output-rules";
export const OUTPUT_RULES_CHANGED_EVENT = "foxinal:output-rules-changed";

export const OUTPUT_RULE_COLORS: Record<
  OutputRuleColor,
  {
    label: string;
    bg: string;
    fg: string;
    swatch: string;
  }
> = {
  red: {
    label: "Red",
    bg: "rgba(239, 68, 68, 0.24)",
    fg: "#fca5a5",
    swatch: "#ef4444",
  },
  amber: {
    label: "Amber",
    bg: "rgba(245, 158, 11, 0.22)",
    fg: "#fcd34d",
    swatch: "#f59e0b",
  },
  green: {
    label: "Green",
    bg: "rgba(34, 197, 94, 0.22)",
    fg: "#86efac",
    swatch: "#22c55e",
  },
  cyan: {
    label: "Cyan",
    bg: "rgba(6, 182, 212, 0.20)",
    fg: "#67e8f9",
    swatch: "#06b6d4",
  },
  purple: {
    label: "Purple",
    bg: "rgba(168, 85, 247, 0.22)",
    fg: "#d8b4fe",
    swatch: "#a855f7",
  },
};

export const DEFAULT_OUTPUT_RULES: OutputRule[] = [
  {
    id: "preset-errors",
    name: "Errors & Panics",
    pattern: "\\b(?:ERROR|FATAL|CRITICAL|Exception|Traceback|panic:)\\b",
    enabled: true,
    caseSensitive: true,
    wholeLine: false,
    color: "red",
    action: "none",
    builtin: true,
  },
  {
    id: "preset-warnings",
    name: "Warnings",
    pattern: "\\b(?:WARN(?:ING)?|DEPRECATED)\\b",
    enabled: true,
    caseSensitive: true,
    wholeLine: false,
    color: "amber",
    action: "none",
    builtin: true,
  },
  {
    id: "preset-success",
    name: "Success & Ready",
    pattern: "\\b(?:SUCCESS|PASSED|READY|200 OK)\\b",
    enabled: true,
    caseSensitive: true,
    wholeLine: false,
    color: "green",
    action: "none",
    builtin: true,
  },
  {
    id: "preset-ipv4",
    name: "IPv4 Addresses",
    pattern:
      "\\b(?:25[0-5]|2[0-4]\\d|1?\\d\\d?)(?:\\.(?:25[0-5]|2[0-4]\\d|1?\\d\\d?)){3}\\b",
    enabled: true,
    caseSensitive: false,
    wholeLine: false,
    color: "cyan",
    action: "none",
    builtin: true,
  },
  {
    id: "preset-http-errors",
    name: "HTTP 4xx / 5xx",
    pattern: "\\b[45]\\d{2}\\b",
    enabled: false,
    caseSensitive: false,
    wholeLine: false,
    color: "purple",
    action: "none",
    builtin: true,
  },
];

export type CompiledRegexResult =
  | { ok: true; regex: RegExp }
  | { ok: false; error: string };

export function compileOutputRuleRegex(
  pattern: string,
  caseSensitive = false,
): CompiledRegexResult {
  if (!pattern || !pattern.trim()) {
    return { ok: false, error: "Pattern cannot be empty." };
  }
  try {
    const flags = caseSensitive ? "g" : "gi";
    const regex = new RegExp(pattern, flags);
    return { ok: true, regex };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid regular expression.",
    };
  }
}

function isRuleColor(value: unknown): value is OutputRuleColor {
  return (
    value === "red" ||
    value === "amber" ||
    value === "green" ||
    value === "cyan" ||
    value === "purple"
  );
}

function isTriggerAction(value: unknown): value is OutputTriggerAction {
  return (
    value === "none" ||
    value === "toast" ||
    value === "beep" ||
    value === "send-text"
  );
}

export function loadOutputRules(): OutputRule[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return DEFAULT_OUTPUT_RULES.map((r) => ({ ...r }));
    }
    const raw = window.localStorage.getItem(OUTPUT_RULES_STORAGE_KEY);
    if (!raw) return DEFAULT_OUTPUT_RULES.map((r) => ({ ...r }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return DEFAULT_OUTPUT_RULES.map((r) => ({ ...r }));
    }
    const valid: OutputRule[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const r = item as Partial<OutputRule>;
      if (typeof r.id !== "string" || typeof r.name !== "string") continue;
      if (typeof r.pattern !== "string") continue;
      if (!compileOutputRuleRegex(r.pattern, Boolean(r.caseSensitive)).ok) {
        continue;
      }
      valid.push({
        id: r.id,
        name: r.name,
        pattern: r.pattern,
        enabled: typeof r.enabled === "boolean" ? r.enabled : true,
        caseSensitive: Boolean(r.caseSensitive),
        wholeLine: Boolean(r.wholeLine),
        color: isRuleColor(r.color) ? r.color : "amber",
        action: isTriggerAction(r.action) ? r.action : "none",
        actionText: typeof r.actionText === "string" ? r.actionText : undefined,
        builtin: Boolean(r.builtin),
      });
    }
    return valid;
  } catch {
    return DEFAULT_OUTPUT_RULES.map((r) => ({ ...r }));
  }
}

export function saveOutputRules(rules: OutputRule[]): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(
      OUTPUT_RULES_STORAGE_KEY,
      JSON.stringify(rules),
    );
    window.dispatchEvent(new CustomEvent(OUTPUT_RULES_CHANGED_EVENT));
  } catch {
    // Ignore storage failures.
  }
}

export function subscribeOutputRules(onChange: (rules: OutputRule[]) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handleStorage = (e: StorageEvent) => {
    if (e.key === OUTPUT_RULES_STORAGE_KEY) {
      onChange(loadOutputRules());
    }
  };
  const handleLocal = () => {
    onChange(loadOutputRules());
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(OUTPUT_RULES_CHANGED_EVENT, handleLocal);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(OUTPUT_RULES_CHANGED_EVENT, handleLocal);
  };
}
