export type TerminalShortcutAction =
  | { type: "tab-index"; index: number }
  | { type: "tab-prev" }
  | { type: "tab-next" }
  | { type: "close-pane" }
  | { type: "pane-prev" }
  | { type: "pane-next" };

export function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad|ipod/i.test(navigator.platform);
}

export function matchTerminalShortcut(
  ev: Pick<
    KeyboardEvent,
    "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
  >,
  isMac: boolean,
): TerminalShortcutAction | null {
  const key = ev.key.toLowerCase();

  // Digit 1..9 (check both key and Digit1..9 code for shifted/Alt layouts)
  let digit: number | null = null;
  if (/^[1-9]$/.test(ev.key)) {
    digit = Number(ev.key);
  } else if (/^Digit[1-9]$/.test(ev.code)) {
    digit = Number(ev.code.slice(5));
  }

  if (isMac) {
    if (ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey) {
      if (digit !== null) return { type: "tab-index", index: digit - 1 };
      if (key === "w") return { type: "close-pane" };
      if (ev.key === "[") return { type: "tab-prev" };
      if (ev.key === "]") return { type: "tab-next" };
    }
    if (ev.metaKey && ev.shiftKey && !ev.ctrlKey && !ev.altKey) {
      if (ev.key === "{" || ev.code === "BracketLeft") return { type: "tab-prev" };
      if (ev.key === "}" || ev.code === "BracketRight") return { type: "tab-next" };
    }
    if (ev.metaKey && ev.altKey && !ev.ctrlKey && !ev.shiftKey) {
      if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        return { type: "pane-prev" };
      }
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        return { type: "pane-next" };
      }
    }
    return null;
  }

  // Linux / Windows: support both Ctrl+1..9 and Alt+1..9 for tab switching
  if (
    !ev.metaKey &&
    !ev.shiftKey &&
    ((ev.altKey && !ev.ctrlKey) || (ev.ctrlKey && !ev.altKey))
  ) {
    if (digit !== null) return { type: "tab-index", index: digit - 1 };
  }
  if (ev.ctrlKey && !ev.altKey && !ev.metaKey && !ev.shiftKey) {
    if (ev.key === "PageUp") return { type: "tab-prev" };
    if (ev.key === "PageDown") return { type: "tab-next" };
  }
  if (ev.ctrlKey && ev.shiftKey && !ev.altKey && !ev.metaKey) {
    if (key === "w") return { type: "close-pane" };
    if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
      return { type: "pane-prev" };
    }
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
      return { type: "pane-next" };
    }
  }

  return null;
}
