import {
  compileOutputRuleRegex,
  type OutputRule,
} from "@/settings/outputRules";

const TRIGGER_COOLDOWN_MS = 2500;
const LINE_BUFFER_MAX = 4096;

function stripAnsiForTriggers(input: string): string {
  return input
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "");
}

export function playTriggerBeep(): void {
  try {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 200);
  } catch {
    // Ignore audio context restrictions.
  }
}

export type OutputTriggerProcessorOptions = {
  getRules: () => OutputRule[];
  isNormalBuffer: () => boolean;
  onToast: (rule: OutputRule, matchedLine: string) => void;
  onBeep: () => void;
  onSendText: (text: string) => void;
  now?: () => number;
};

export function createOutputTriggerProcessor({
  getRules,
  isNormalBuffer,
  onToast,
  onBeep,
  onSendText,
  now = () => Date.now(),
}: OutputTriggerProcessorOptions) {
  let lineBuffer = "";
  const lastFiredByRule = new Map<string, number>();

  const evaluateLine = (rawLine: string) => {
    const clean = stripAnsiForTriggers(rawLine).trim();
    if (!clean) return;
    if (!isNormalBuffer()) return;

    const ts = now();
    for (const rule of getRules()) {
      if (!rule.enabled || rule.action === "none") continue;
      const compiled = compileOutputRuleRegex(
        rule.pattern,
        Boolean(rule.caseSensitive),
      );
      if (!compiled.ok) continue;

      compiled.regex.lastIndex = 0;
      if (!compiled.regex.test(clean)) continue;

      const lastFired = lastFiredByRule.get(rule.id) ?? 0;
      if (ts - lastFired < TRIGGER_COOLDOWN_MS) continue;
      lastFiredByRule.set(rule.id, ts);

      if (rule.action === "toast") {
        onToast(rule, clean);
      } else if (rule.action === "beep") {
        onBeep();
      } else if (rule.action === "send-text" && rule.actionText) {
        onSendText(rule.actionText);
      }
    }
  };

  return {
    pushChunk(chunk: string) {
      if (!chunk) return;
      lineBuffer += chunk.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      if (lineBuffer.length > LINE_BUFFER_MAX) {
        lineBuffer = lineBuffer.slice(-LINE_BUFFER_MAX);
      }
      let nlIdx = lineBuffer.indexOf("\n");
      while (nlIdx !== -1) {
        const line = lineBuffer.slice(0, nlIdx);
        lineBuffer = lineBuffer.slice(nlIdx + 1);
        evaluateLine(line);
        nlIdx = lineBuffer.indexOf("\n");
      }
    },
    reset() {
      lineBuffer = "";
      lastFiredByRule.clear();
    },
  };
}
