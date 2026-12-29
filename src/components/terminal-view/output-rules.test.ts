import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IBuffer, IDecoration, IMarker, Terminal } from "@xterm/xterm";
import {
  compileOutputRuleRegex,
  DEFAULT_OUTPUT_RULES,
  loadOutputRules,
  saveOutputRules,
  type OutputRule,
} from "@/settings/outputRules";
import {
  attachOutputHighlighter,
  compileHighlightRules,
  findHighlightMatches,
  highlightStillOnLine,
} from "./output-highlighter";
import { createOutputTriggerProcessor } from "./output-triggers";

type Listener = () => void;
type BufferListener = (buffer: IBuffer) => void;

function createMockTerminal(initialLines: string[]) {
  const state = {
    lines: [...initialLines],
    cursorY: Math.max(initialLines.length - 1, 0),
    baseY: 0,
    bufferType: "normal" as "normal" | "alternate",
    decorations: [] as Array<{
      disposed: boolean;
      marker: IMarker;
    }>,
  };

  const writeListeners: Listener[] = [];
  const bufferListeners: BufferListener[] = [];

  const makeBuffer = (type: "normal" | "alternate"): IBuffer =>
    ({
      type,
      get cursorY() {
        return state.cursorY;
      },
      cursorX: 0,
      viewportY: 0,
      get baseY() {
        return state.baseY;
      },
      get length() {
        return state.lines.length;
      },
      getLine(y: number) {
        const text = state.lines[y];
        if (text === undefined) return undefined;
        return {
          isWrapped: false,
          length: text.length,
          translateToString: () => text,
        };
      },
      getNullCell: () => ({}) as never,
    }) as IBuffer;

  const term = {
    rows: 24,
    buffer: {
      get active() {
        return makeBuffer(state.bufferType);
      },
      get normal() {
        return makeBuffer("normal");
      },
      get alternate() {
        return makeBuffer("alternate");
      },
      onBufferChange: (listener: BufferListener) => {
        bufferListeners.push(listener);
        return {
          dispose: () => {
            const idx = bufferListeners.indexOf(listener);
            if (idx >= 0) bufferListeners.splice(idx, 1);
          },
        };
      },
    },
    onWriteParsed: (listener: Listener) => {
      writeListeners.push(listener);
      return {
        dispose: () => {
          const idx = writeListeners.indexOf(listener);
          if (idx >= 0) writeListeners.splice(idx, 1);
        },
      };
    },
    registerMarker(offset = 0): IMarker {
      const marker = {
        id: state.decorations.length + 1,
        line: state.baseY + state.cursorY + offset,
        isDisposed: false,
        onDispose: () => ({ dispose() {} }),
        dispose() {
          marker.isDisposed = true;
          marker.line = -1;
        },
      };
      return marker as IMarker;
    },
    registerDecoration(options: { marker: IMarker }): IDecoration | undefined {
      if (state.bufferType !== "normal" || options.marker.isDisposed) {
        return undefined;
      }
      const decoration = {
        marker: options.marker,
        disposed: false,
        isDisposed: false,
        element: undefined,
        onDispose: (listener: () => void) => {
          decorationDisposeListeners.push(listener);
          return { dispose() {} };
        },
        dispose() {
          if (decoration.disposed) return;
          decoration.disposed = true;
          decoration.isDisposed = true;
          for (const listener of decorationDisposeListeners) listener();
        },
      };
      const decorationDisposeListeners: Array<() => void> = [];
      state.decorations.push(decoration);
      return decoration as unknown as IDecoration;
    },
  };

  return {
    term: term as unknown as Terminal,
    state,
    write(lines: string[], cursorY = Math.max(lines.length - 1, 0)) {
      state.lines = [...lines];
      state.cursorY = cursorY;
      for (const listener of writeListeners) listener();
    },
    setBuffer(type: "normal" | "alternate") {
      state.bufferType = type;
      const buffer = makeBuffer(type);
      for (const listener of bufferListeners) listener(buffer);
    },
    liveDecorations() {
      return state.decorations.filter((d) => !d.disposed);
    },
  };
}

describe("output highlighting and triggers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("validates regex patterns safely", () => {
    expect(compileOutputRuleRegex("").ok).toBe(false);
    expect(compileOutputRuleRegex("[unclosed").ok).toBe(false);
    expect(compileOutputRuleRegex("\\bERROR\\b", true).ok).toBe(true);
  });

  it("persists and loads output rules from localStorage", () => {
    expect(loadOutputRules()).toEqual(DEFAULT_OUTPUT_RULES);

    const custom: OutputRule[] = [
      {
        id: "c1",
        name: "Deploy Done",
        pattern: "Deploy succeeded",
        enabled: true,
        color: "green",
        action: "toast",
      },
    ];
    saveOutputRules(custom);
    expect(loadOutputRules()).toHaveLength(1);
    expect(loadOutputRules()[0].name).toBe("Deploy Done");
  });

  it("finds highlight matches accurately without infinite loops on zero-width regexes", () => {
    const compiled = compileHighlightRules([
      ...DEFAULT_OUTPUT_RULES,
      {
        id: "zero",
        name: "ZeroWidth",
        pattern: "\\b",
        enabled: true,
        color: "purple",
        action: "none",
      },
    ]);

    const matches = findHighlightMatches(
      "ERROR: connection to 10.0.1.25 failed (WARN)",
      compiled,
    );

    expect(matches.some((m) => m.ruleName === "Errors & Panics" && m.x === 0)).toBe(
      true,
    );
    expect(matches.some((m) => m.ruleName === "IPv4 Addresses")).toBe(true);
    expect(matches.some((m) => m.ruleName === "Warnings")).toBe(true);
  });

  it("drops a highlight after the decorated slice is rewritten", () => {
    expect(highlightStillOnLine("disk WARN full", 5, 4, "WARN")).toBe(true);
    expect(highlightStillOnLine("    tls_verify = false", 5, 4, "WARN")).toBe(
      false,
    );
  });

  it("clears leftover warning highlights when nano rewrites the same rows", () => {
    const mock = createMockTerminal(["boot ok", "disk WARN full"]);
    const highlighter = attachOutputHighlighter(mock.term, () =>
      DEFAULT_OUTPUT_RULES.map((rule) => ({ ...rule })),
    );

    mock.write(["boot ok", "disk WARN full"]);
    expect(mock.liveDecorations()).toHaveLength(1);

    mock.write(["    tls_verify = false", "    [runners.docker.services]"]);
    expect(mock.liveDecorations()).toHaveLength(0);

    highlighter.dispose();
  });

  it("clears highlights on the alternate buffer and restores them after nano exits", () => {
    const mock = createMockTerminal(["disk WARN full"]);
    const highlighter = attachOutputHighlighter(mock.term, () =>
      DEFAULT_OUTPUT_RULES.map((rule) => ({ ...rule })),
    );

    mock.write(["disk WARN full"]);
    expect(mock.liveDecorations()).toHaveLength(1);

    mock.setBuffer("alternate");
    expect(mock.liveDecorations()).toHaveLength(0);

    mock.setBuffer("normal");
    mock.write(["disk WARN full"]);
    expect(mock.liveDecorations()).toHaveLength(1);

    highlighter.dispose();
  });

  it("fires triggers with ANSI stripping, normal-buffer guard, and cooldown", () => {
    let time = 10_000;
    let normal = true;
    const onToast = vi.fn();
    const onBeep = vi.fn();
    const onSendText = vi.fn();

    const rules: OutputRule[] = [
      {
        id: "t-toast",
        name: "Build Done",
        pattern: "Build succeeded",
        enabled: true,
        color: "green",
        action: "toast",
      },
      {
        id: "t-beep",
        name: "Fatal",
        pattern: "FATAL",
        enabled: true,
        color: "red",
        action: "beep",
      },
      {
        id: "t-send",
        name: "Continue",
        pattern: "Press enter to continue",
        enabled: true,
        color: "cyan",
        action: "send-text",
        actionText: "\\n",
      },
    ];

    const processor = createOutputTriggerProcessor({
      getRules: () => rules,
      isNormalBuffer: () => normal,
      onToast,
      onBeep,
      onSendText,
      now: () => time,
    });

    // Split across chunks with ANSI escape codes
    processor.pushChunk("\x1b[32mBuild ");
    processor.pushChunk("succeeded\x1b[0m in 1.2s\n");
    expect(onToast).toHaveBeenCalledTimes(1);

    // Within cooldown (2500ms) -> suppressed
    time += 500;
    processor.pushChunk("Build succeeded again\n");
    expect(onToast).toHaveBeenCalledTimes(1);

    // After cooldown -> fires again
    time += 3000;
    processor.pushChunk("Build succeeded final\n");
    expect(onToast).toHaveBeenCalledTimes(2);

    // Alternate buffer (e.g. vim/htop) -> suppressed
    normal = false;
    processor.pushChunk("FATAL error inside vim\n");
    expect(onBeep).not.toHaveBeenCalled();

    // Back to normal buffer -> fires
    normal = true;
    processor.pushChunk("FATAL crash\nPress enter to continue\n");
    expect(onBeep).toHaveBeenCalledTimes(1);
    expect(onSendText).toHaveBeenCalledWith("\\n");
  });
});
