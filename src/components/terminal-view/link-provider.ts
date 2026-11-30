import { type ILink, type ILinkProvider, type Terminal } from "@xterm/xterm";

export type DetectedTerminalLink = {
  startIndex: number;
  length: number;
  kind: "url" | "file";
  target: string;
  rawText: string;
  line?: number;
  column?: number;
};

const URL_RE = /https?:\/\/[^\s<>"'`{}|\\^]+/gi;

// Matches:
//  - Absolute POSIX paths: /etc/nginx/nginx.conf, /var/log/app.log:42:5
//  - Tilde paths: ~/.ssh/config, ~/app/docker-compose.yml
//  - Relative paths: ./src/index.ts, ../config.json, src/app/page.tsx:10
const FILE_PATH_RE =
  /(?:~\/|\.\.?\/|\/|(?:[A-Za-z0-9_.-]+\/)+)[A-Za-z0-9_.@+-]+(?:\/[A-Za-z0-9_.@+-]+)*(?::(\d+)(?::(\d+))?)?/g;

const DATE_LIKE_RE = /^\d{4}\/\d{1,2}\/\d{1,2}$/;
const NUMERIC_RATIO_RE = /^\d+\/\d+$/;

function trimUrlTrailingPunctuation(raw: string): string {
  let result = raw;
  while (result.length > 0) {
    const last = result[result.length - 1];
    if (".,;:!?\"'".includes(last)) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === ")") {
      const opens = (result.match(/\(/g) ?? []).length;
      const closes = (result.match(/\)/g) ?? []).length;
      if (closes > opens) {
        result = result.slice(0, -1);
        continue;
      }
    }
    if (last === "]") {
      const opens = (result.match(/\[/g) ?? []).length;
      const closes = (result.match(/\]/g) ?? []).length;
      if (closes > opens) {
        result = result.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return result;
}

function isBoundaryBefore(line: string, index: number): boolean {
  if (index === 0) return true;
  const ch = line[index - 1];
  return /[\s"'`(\[{<:=,]/.test(ch);
}

function isLikelyFilePath(cleanPath: string, hasLineCol: boolean): boolean {
  if (!cleanPath || cleanPath === "/" || cleanPath === "./" || cleanPath === "../") {
    return false;
  }
  if (cleanPath.startsWith("//")) return false;
  if (DATE_LIKE_RE.test(cleanPath) || NUMERIC_RATIO_RE.test(cleanPath)) {
    return false;
  }
  // Require either a leading path prefix (/ or ~/ or ./ or ../) or an extension / line:col
  if (
    cleanPath.startsWith("/") ||
    cleanPath.startsWith("~/") ||
    cleanPath.startsWith("./") ||
    cleanPath.startsWith("../")
  ) {
    return cleanPath.length >= 2;
  }
  if (hasLineCol) return true;
  const lastSegment = cleanPath.split("/").pop() ?? "";
  return lastSegment.includes(".");
}

export function findTerminalLinks(lineText: string): DetectedTerminalLink[] {
  const links: DetectedTerminalLink[] = [];
  const occupied: Array<{ start: number; end: number }> = [];

  URL_RE.lastIndex = 0;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = URL_RE.exec(lineText)) !== null) {
    const trimmed = trimUrlTrailingPunctuation(urlMatch[0]);
    if (!trimmed) continue;
    const startIndex = urlMatch.index;
    const endIndex = startIndex + trimmed.length;
    occupied.push({ start: startIndex, end: endIndex });
    links.push({
      startIndex,
      length: trimmed.length,
      kind: "url",
      target: trimmed,
      rawText: trimmed,
    });
  }

  FILE_PATH_RE.lastIndex = 0;
  let fileMatch: RegExpExecArray | null;
  while ((fileMatch = FILE_PATH_RE.exec(lineText)) !== null) {
    const startIndex = fileMatch.index;
    const rawText = fileMatch[0];
    const endIndex = startIndex + rawText.length;

    if (!isBoundaryBefore(lineText, startIndex)) continue;
    if (
      occupied.some(
        (range) => startIndex < range.end && endIndex > range.start,
      )
    ) {
      continue;
    }

    const lineNum = fileMatch[1] ? Number(fileMatch[1]) : undefined;
    const colNum = fileMatch[2] ? Number(fileMatch[2]) : undefined;
    const suffixLen =
      (fileMatch[1] ? `:${fileMatch[1]}`.length : 0) +
      (fileMatch[2] ? `:${fileMatch[2]}`.length : 0);
    const target = suffixLen > 0 ? rawText.slice(0, -suffixLen) : rawText;

    if (!isLikelyFilePath(target, lineNum !== undefined)) continue;

    links.push({
      startIndex,
      length: rawText.length,
      kind: "file",
      target,
      rawText,
      line: lineNum,
      column: colNum,
    });
  }

  return links.sort((a, b) => a.startIndex - b.startIndex);
}

export function isLinkModifierPressed(event: MouseEvent): boolean {
  return event.metaKey || event.ctrlKey;
}

export type TerminalLinkActions = {
  onOpenUrl: (url: string) => void;
  onOpenFile: (filePath: string) => void;
};

export function createTerminalLinkProvider(
  term: Terminal,
  actions: TerminalLinkActions,
): ILinkProvider {
  return {
    provideLinks(bufferLineNumber: number, callback: (links: ILink[] | undefined) => void) {
      const line = term.buffer.active.getLine(bufferLineNumber - 1);
      if (!line) {
        callback(undefined);
        return;
      }

      const lineText = line.translateToString(true);
      const detected = findTerminalLinks(lineText);
      if (detected.length === 0) {
        callback(undefined);
        return;
      }

      const xtermLinks: ILink[] = detected.map((item) => ({
        range: {
          start: { x: item.startIndex + 1, y: bufferLineNumber },
          end: { x: item.startIndex + item.length, y: bufferLineNumber },
        },
        text: item.rawText,
        decorations: {
          pointerCursor: true,
          underline: true,
        },
        activate(event: MouseEvent) {
          if (!isLinkModifierPressed(event)) return;
          if (item.kind === "url") {
            actions.onOpenUrl(item.target);
          } else {
            actions.onOpenFile(item.target);
          }
        },
      }));

      callback(xtermLinks);
    },
  };
}
