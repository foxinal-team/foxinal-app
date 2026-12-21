export type SshConfigOption = {
  key: string;
  values: string[];
};

export type SshConfigBlock =
  | { kind: "defaults"; options: SshConfigOption[]; includes: string[] }
  | {
      kind: "host";
      patterns: string[];
      options: SshConfigOption[];
      includes: string[];
    }
  | { kind: "match"; includes: string[] };

export type ParsedSshConfig = {
  blocks: SshConfigBlock[];
};

const MULTI_VALUE_KEYS = new Set(["identityfile"]);

export function isWildcardPattern(pattern: string): boolean {
  const value = pattern.trim();
  if (!value) return true;
  return value.includes("*") || value.includes("?") || value.startsWith("!");
}

export function concreteHostAliases(patterns: string[]): string[] {
  return patterns
    .map((pattern) => pattern.trim())
    .filter((pattern) => pattern.length > 0 && !isWildcardPattern(pattern));
}

function stripComment(line: string): string {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#") return line.slice(0, i);
  }
  return line;
}

function tokenize(line: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch) || ch === "=") {
      if (current) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current) tokens.push(current);
  return tokens;
}

function emptyDefaults(): Extract<SshConfigBlock, { kind: "defaults" }> {
  return { kind: "defaults", options: [], includes: [] };
}

export function parseSshConfig(text: string): ParsedSshConfig {
  const blocks: SshConfigBlock[] = [emptyDefaults()];
  let current: SshConfigBlock = blocks[0];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = stripComment(rawLine).trim();
    if (!line) continue;
    const tokens = tokenize(line);
    if (tokens.length === 0) continue;

    const key = tokens[0].toLowerCase();
    const values = tokens.slice(1);

    if (key === "host") {
      current = {
        kind: "host",
        patterns: values,
        options: [],
        includes: [],
      };
      blocks.push(current);
      continue;
    }

    if (key === "match") {
      current = { kind: "match", includes: [] };
      blocks.push(current);
      continue;
    }

    if (key === "include") {
      current.includes.push(...values);
      continue;
    }

    if (current.kind === "match") continue;
    current.options.push({ key, values });
  }

  return { blocks };
}

export type SshOptionMap = {
  hostname?: string;
  user?: string;
  port?: number;
  identityFiles: string[];
  proxyJump?: string;
  proxyCommand?: string;
};

export function emptyOptionMap(): SshOptionMap {
  return { identityFiles: [] };
}

export function applyOptions(
  target: SshOptionMap,
  options: SshConfigOption[],
): SshOptionMap {
  const next: SshOptionMap = {
    ...target,
    identityFiles: [...target.identityFiles],
  };

  for (const option of options) {
    const value = option.values.join(" ").trim();
    if (!value && !MULTI_VALUE_KEYS.has(option.key)) continue;

    switch (option.key) {
      case "hostname":
        next.hostname = option.values[0] ?? value;
        break;
      case "user":
        next.user = option.values[0] ?? value;
        break;
      case "port": {
        const port = Number(option.values[0] ?? value);
        if (Number.isInteger(port) && port >= 1 && port <= 65535) {
          next.port = port;
        }
        break;
      }
      case "identityfile":
        for (const file of option.values) {
          if (file && !next.identityFiles.includes(file)) {
            next.identityFiles.push(file);
          }
        }
        break;
      case "proxyjump":
        next.proxyJump = option.values[0] ?? value;
        break;
      case "proxycommand":
        next.proxyCommand = option.values.join(" ");
        break;
      default:
        break;
    }
  }

  return next;
}

export function isEncryptedPrivateKey(pem: string): boolean {
  const text = pem.trim();
  if (/Proc-Type:\s*4\s*,\s*ENCRYPTED/i.test(text)) return true;
  if (!text.includes("BEGIN OPENSSH PRIVATE KEY")) return false;

  const body = text
    .replace(/-----BEGIN OPENSSH PRIVATE KEY-----/g, "")
    .replace(/-----END OPENSSH PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  if (!body) return false;

  try {
    const binary = Uint8Array.from(atob(body), (ch) => ch.charCodeAt(0));
    const magic = "openssh-key-v1\0";
    if (binary.length < magic.length + 4) return false;
    for (let i = 0; i < magic.length; i += 1) {
      if (binary[i] !== magic.charCodeAt(i)) return false;
    }
    const cipherLen =
      (binary[magic.length] << 24) |
      (binary[magic.length + 1] << 16) |
      (binary[magic.length + 2] << 8) |
      binary[magic.length + 3];
    const start = magic.length + 4;
    const cipher = new TextDecoder().decode(binary.slice(start, start + cipherLen));
    return cipher !== "none";
  } catch {
    return false;
  }
}

export function looksLikePrivateKey(pem: string): boolean {
  return /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(pem);
}
