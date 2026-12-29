import {
  type IDecoration,
  type IDisposable,
  type IMarker,
  type Terminal,
} from "@xterm/xterm";
import {
  compileOutputRuleRegex,
  OUTPUT_RULE_COLORS,
  type OutputRule,
  type OutputRuleColor,
} from "@/settings/outputRules";

export type HighlightMatch = {
  x: number; // 0-based column
  width: number;
  color: OutputRuleColor;
  ruleName: string;
};

type CompiledHighlightRule = {
  rule: OutputRule;
  regex: RegExp;
};

type TrackedHighlight = {
  decoration: IDecoration;
  marker: IMarker;
  x: number;
  width: number;
  matchedText: string;
};

const MAX_MATCHES_PER_LINE = 24;
const MAX_LINES_PER_BATCH = 120;
const MAX_ACTIVE_DECORATIONS = 400;

export function compileHighlightRules(rules: OutputRule[]): CompiledHighlightRule[] {
  const compiled: CompiledHighlightRule[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const res = compileOutputRuleRegex(rule.pattern, Boolean(rule.caseSensitive));
    if (res.ok) {
      compiled.push({ rule, regex: res.regex });
    }
  }
  return compiled;
}

export function findHighlightMatches(
  lineText: string,
  compiledRules: CompiledHighlightRule[],
): HighlightMatch[] {
  if (!lineText || compiledRules.length === 0) return [];
  const matches: HighlightMatch[] = [];

  for (const { rule, regex } of compiledRules) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    let perRuleCount = 0;
    while ((m = regex.exec(lineText)) !== null) {
      if (m[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }
      if (rule.wholeLine) {
        matches.push({
          x: 0,
          width: lineText.length,
          color: rule.color,
          ruleName: rule.name,
        });
        break;
      }
      matches.push({
        x: m.index,
        width: m[0].length,
        color: rule.color,
        ruleName: rule.name,
      });
      perRuleCount += 1;
      if (perRuleCount >= MAX_MATCHES_PER_LINE || matches.length >= MAX_MATCHES_PER_LINE) {
        break;
      }
    }
    if (matches.length >= MAX_MATCHES_PER_LINE) break;
  }

  return matches;
}

/** True when the decorated slice is still the original match on this line. */
export function highlightStillOnLine(
  lineText: string,
  x: number,
  width: number,
  matchedText: string,
): boolean {
  if (width <= 0 || matchedText.length === 0) return false;
  return lineText.slice(x, x + width) === matchedText;
}

export function attachOutputHighlighter(
  term: Terminal,
  getRules: () => OutputRule[],
): IDisposable {
  const tracked: TrackedHighlight[] = [];
  let lastScannedAbsRow = -1;
  let alternateActive = false;

  const disposeTracked = (item: TrackedHighlight) => {
    item.decoration.dispose();
  };

  const disposeAll = () => {
    while (tracked.length > 0) {
      const item = tracked.pop();
      if (item) disposeTracked(item);
    }
  };

  const pushTracked = (item: TrackedHighlight) => {
    tracked.push(item);
    if (tracked.length > MAX_ACTIVE_DECORATIONS) {
      const oldest = tracked.shift();
      if (oldest) disposeTracked(oldest);
    }
  };

  const pruneStale = () => {
    const buffer = term.buffer.normal;
    for (let i = tracked.length - 1; i >= 0; i--) {
      const item = tracked[i];
      const lineIndex = item.marker.line;
      const line = lineIndex >= 0 ? buffer.getLine(lineIndex) : undefined;
      const text = line?.translateToString(true) ?? "";
      if (
        item.marker.isDisposed ||
        !highlightStillOnLine(text, item.x, item.width, item.matchedText)
      ) {
        tracked.splice(i, 1);
        disposeTracked(item);
      }
    }
  };

  const alreadyHighlighted = (
    absRow: number,
    match: HighlightMatch,
    matchedText: string,
  ) =>
    tracked.some(
      (item) =>
        item.marker.line === absRow &&
        item.x === match.x &&
        item.width === match.width &&
        item.matchedText === matchedText,
    );

  const decorateLine = (
    absRow: number,
    compiled: CompiledHighlightRule[],
    cursorAbsRow: number,
  ) => {
    const line = term.buffer.normal.getLine(absRow);
    if (!line) return;
    const text = line.translateToString(true);
    if (!text) return;

    const matches = findHighlightMatches(text, compiled);
    if (matches.length === 0) return;

    const offset = absRow - cursorAbsRow;
    for (const match of matches) {
      const matchedText = text.slice(match.x, match.x + match.width);
      if (!matchedText || alreadyHighlighted(absRow, match, matchedText)) {
        continue;
      }
      const marker = term.registerMarker(offset);
      if (!marker) continue;
      const palette = OUTPUT_RULE_COLORS[match.color];
      const decoration = term.registerDecoration({
        marker,
        x: match.x,
        width: match.width,
        backgroundColor: palette.bg,
        foregroundColor: palette.fg,
        layer: "bottom",
      });
      if (decoration) {
        decoration.onDispose(() => {
          marker.dispose();
        });
        pushTracked({
          decoration,
          marker,
          x: match.x,
          width: match.width,
          matchedText,
        });
      } else {
        marker.dispose();
      }
    }
  };

  const scanNormalBuffer = (restoreAll: boolean) => {
    const buffer = term.buffer.normal;
    const compiled = compileHighlightRules(getRules());
    if (compiled.length === 0) {
      disposeAll();
      lastScannedAbsRow = buffer.baseY + buffer.cursorY;
      return;
    }

    const currentAbsRow = buffer.baseY + buffer.cursorY;
    if (restoreAll || currentAbsRow < lastScannedAbsRow) {
      disposeAll();
      lastScannedAbsRow = -1;
    } else {
      pruneStale();
    }

    const startRow = restoreAll
      ? 0
      : Math.max(lastScannedAbsRow + 1, currentAbsRow - MAX_LINES_PER_BATCH, 0);

    for (let absRow = startRow; absRow <= currentAbsRow; absRow++) {
      decorateLine(absRow, compiled, currentAbsRow);
    }

    // Rewritten viewport rows (same cursor line, clear, in-place TUI) are not
    // "new" lines, so rescan them after pruning stale decorations.
    const viewportStart = buffer.baseY;
    const viewportEnd = Math.min(
      buffer.baseY + term.rows - 1,
      Math.max(currentAbsRow, buffer.length - 1),
    );
    for (let absRow = viewportStart; absRow <= viewportEnd; absRow++) {
      if (absRow >= startRow && absRow <= currentAbsRow) continue;
      decorateLine(absRow, compiled, currentAbsRow);
    }

    lastScannedAbsRow = currentAbsRow;
  };

  const syncHighlights = () => {
    if (term.buffer.active.type !== "normal") {
      disposeAll();
      lastScannedAbsRow = -1;
      alternateActive = true;
      return;
    }

    const restoreAll = alternateActive;
    alternateActive = false;
    scanNormalBuffer(restoreAll);
  };

  const writeDisposable = term.onWriteParsed(syncHighlights);
  const bufferDisposable = term.buffer.onBufferChange(syncHighlights);

  return {
    dispose: () => {
      writeDisposable.dispose();
      bufferDisposable.dispose();
      disposeAll();
    },
  };
}
