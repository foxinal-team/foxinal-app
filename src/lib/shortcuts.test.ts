import { describe, expect, it } from "vitest";
import { matchTerminalShortcut } from "./shortcuts";

function ev(
  overrides: Partial<{
    key: string;
    code: string;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
  }>,
) {
  return {
    key: "",
    code: "",
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  };
}

describe("cross-platform terminal shortcuts", () => {
  it("matches macOS Cmd shortcuts without colliding with Ctrl shell keys", () => {
    expect(matchTerminalShortcut(ev({ key: "1", metaKey: true }), true)).toEqual({
      type: "tab-index",
      index: 0,
    });
    expect(matchTerminalShortcut(ev({ key: "w", metaKey: true }), true)).toEqual({
      type: "close-pane",
    });
    expect(matchTerminalShortcut(ev({ key: "[", metaKey: true }), true)).toEqual({
      type: "tab-prev",
    });
    expect(matchTerminalShortcut(ev({ key: "]", metaKey: true }), true)).toEqual({
      type: "tab-next",
    });
    expect(
      matchTerminalShortcut(
        ev({ key: "ArrowRight", metaKey: true, altKey: true }),
        true,
      ),
    ).toEqual({ type: "pane-next" });

    // Ctrl+W on macOS must pass through to shell (delete word)
    expect(matchTerminalShortcut(ev({ key: "w", ctrlKey: true }), true)).toBeNull();
  });

  it("matches Linux/Windows shortcuts without colliding with Ctrl+W", () => {
    expect(matchTerminalShortcut(ev({ key: "1", ctrlKey: true }), false)).toEqual({
      type: "tab-index",
      index: 0,
    });
    expect(matchTerminalShortcut(ev({ key: "2", altKey: true }), false)).toEqual({
      type: "tab-index",
      index: 1,
    });
    expect(
      matchTerminalShortcut(
        ev({ key: "W", ctrlKey: true, shiftKey: true }),
        false,
      ),
    ).toEqual({ type: "close-pane" });
    expect(
      matchTerminalShortcut(ev({ key: "PageUp", ctrlKey: true }), false),
    ).toEqual({ type: "tab-prev" });
    expect(
      matchTerminalShortcut(ev({ key: "PageDown", ctrlKey: true }), false),
    ).toEqual({ type: "tab-next" });
    expect(
      matchTerminalShortcut(
        ev({ key: "ArrowLeft", ctrlKey: true, shiftKey: true }),
        false,
      ),
    ).toEqual({ type: "pane-prev" });

    // Plain Ctrl+W must pass through to bash/zsh
    expect(matchTerminalShortcut(ev({ key: "w", ctrlKey: true }), false)).toBeNull();
  });
});
