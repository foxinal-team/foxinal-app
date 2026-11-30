import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  compileOutputRuleRegex,
  DEFAULT_OUTPUT_RULES,
  loadOutputRules,
  saveOutputRules,
  type OutputRule,
} from "@/settings/outputRules";
import {
  compileHighlightRules,
  findHighlightMatches,
} from "./output-highlighter";
import { createOutputTriggerProcessor } from "./output-triggers";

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
