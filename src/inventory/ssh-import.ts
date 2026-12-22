import { invoke } from "@tauri-apps/api/core";
import { fsHomeDir } from "@/sftp/api";
import {
  applyOptions,
  concreteHostAliases,
  emptyOptionMap,
  isEncryptedPrivateKey,
  isWildcardPattern,
  looksLikePrivateKey,
  parseSshConfig,
  type SshConfigBlock,
  type SshOptionMap,
} from "./ssh-config";
import {
  createId,
  DEFAULT_SSH_PORT,
  type HostItem,
  type InventoryItem,
} from "./types";

const MAX_INCLUDE_DEPTH = 8;

export type SshImportKeyStatus =
  | "none"
  | "loaded"
  | "encrypted"
  | "missing"
  | "invalid";

export type SshImportCandidate = {
  id: string;
  name: string;
  address: string;
  port: number;
  username: string;
  authMethod: "password" | "key";
  privateKey: string;
  keyStatus: SshImportKeyStatus;
  identityPath?: string;
  proxyJump?: string;
  warnings: string[];
  duplicate: boolean;
};

export type SshImportPreview = {
  sourcePath: string;
  candidates: SshImportCandidate[];
  warnings: string[];
};

export type SshImportIo = {
  homeDir: string;
  username: string;
  readFile: (path: string) => Promise<string>;
};

function joinPath(...parts: string[]): string {
  const raw = parts.filter(Boolean).join("/");
  const windows = /^[A-Za-z]:[\\/]/.test(parts[0] ?? "") || raw.includes("\\");
  const sep = windows ? "\\" : "/";
  return raw.replace(/[\\/]+/g, sep);
}

function dirname(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  if (idx <= 0) return normalized.startsWith("/") ? "/" : ".";
  return path.includes("\\")
    ? normalized.slice(0, idx).replace(/\//g, "\\")
    : normalized.slice(0, idx);
}

function isAbsolutePath(path: string): boolean {
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path);
}

export function expandSshPath(
  value: string,
  homeDir: string,
  baseDir: string,
): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  if (trimmed === "~") return homeDir;
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return joinPath(homeDir, trimmed.slice(2));
  }
  if (isAbsolutePath(trimmed)) return trimmed;
  return joinPath(baseDir, trimmed);
}

export function defaultSshConfigPath(homeDir: string): string {
  return joinPath(homeDir, ".ssh", "config");
}

function hostEndpointKey(host: {
  address: string;
  port: number;
  username: string;
}): string {
  return `${host.username.trim().toLowerCase()}@${host.address.trim().toLowerCase()}:${host.port}`;
}

export function existingHostKeys(items: InventoryItem[]): Set<string> {
  const keys = new Set<string>();
  for (const item of items) {
    if (item.kind !== "host") continue;
    keys.add(hostEndpointKey(item));
  }
  return keys;
}

async function readKeyFile(
  io: SshImportIo,
  identityPath: string,
): Promise<{ status: SshImportKeyStatus; privateKey: string }> {
  try {
    const pem = await io.readFile(identityPath);
    if (!looksLikePrivateKey(pem)) {
      return { status: "invalid", privateKey: "" };
    }
    if (isEncryptedPrivateKey(pem)) {
      return { status: "encrypted", privateKey: "" };
    }
    return { status: "loaded", privateKey: pem.trim() };
  } catch {
    return { status: "missing", privateKey: "" };
  }
}

type FlattenState = {
  blocks: SshConfigBlock[];
  warnings: string[];
  seenFiles: Set<string>;
};

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `^${escaped.replace(/\*/g, ".*").replace(/\?/g, ".")}$`,
  );
}

function hostBlockMatches(patterns: string[], alias: string): boolean {
  let matched = false;
  for (const pattern of patterns) {
    const negated = pattern.startsWith("!");
    const raw = negated ? pattern.slice(1) : pattern;
    const hit =
      raw === alias ||
      (isWildcardPattern(raw) && globToRegExp(raw).test(alias));
    if (hit && negated) return false;
    if (hit) matched = true;
  }
  return matched;
}

function optionsForAlias(alias: string, blocks: SshConfigBlock[]): SshOptionMap {
  let next = emptyOptionMap();
  const seen = new Set<string>();

  for (const block of blocks) {
    if (block.kind === "match") continue;
    const applies =
      block.kind === "defaults" ||
      (block.kind === "host" && hostBlockMatches(block.patterns, alias));
    if (!applies) continue;

    const fresh = block.options.filter((option) => {
      if (seen.has(option.key)) return false;
      seen.add(option.key);
      return true;
    });
    next = applyOptions(next, fresh);
  }

  return next;
}

async function flattenFile(
  path: string,
  io: SshImportIo,
  includeBase: string,
  state: FlattenState,
  depth: number,
): Promise<void> {
  if (state.seenFiles.has(path)) {
    state.warnings.push(`Skipped Include loop at ${path}`);
    return;
  }
  if (depth > MAX_INCLUDE_DEPTH) {
    state.warnings.push(`Skipped Include deeper than ${MAX_INCLUDE_DEPTH}: ${path}`);
    return;
  }

  let text: string;
  try {
    text = await io.readFile(path);
  } catch (err) {
    const message =
      typeof err === "string" && err.trim()
        ? err
        : err instanceof Error
          ? err.message
          : `Could not read ${path}`;
    throw new Error(message);
  }

  state.seenFiles.add(path);
  const parsed = parseSshConfig(text);

  for (const block of parsed.blocks) {
    for (const includePath of block.includes) {
      if (includePath.includes("*") || includePath.includes("?")) {
        state.warnings.push(`Skipped glob Include “${includePath}” in ${path}`);
        continue;
      }
      const nextPath = expandSshPath(includePath, io.homeDir, includeBase);
      try {
        await flattenFile(nextPath, io, dirname(nextPath), state, depth + 1);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : `Could not read ${nextPath}`;
        state.warnings.push(message);
      }
    }

    if (block.kind === "match") {
      state.warnings.push(`Skipped Match block in ${path}`);
      continue;
    }

    state.blocks.push(block);
  }
}

async function candidateFromOptions(
  alias: string,
  options: SshOptionMap,
  io: SshImportIo,
  includeBase: string,
  existing: Set<string>,
): Promise<SshImportCandidate> {
  const address = (options.hostname || alias).trim();
  const username = (options.user || io.username).trim();
  const port = options.port ?? DEFAULT_SSH_PORT;
  const warnings: string[] = [];

  const proxyJump =
    options.proxyJump && options.proxyJump.toLowerCase() !== "none"
      ? options.proxyJump.trim()
      : undefined;
  if (proxyJump?.includes(",")) {
    warnings.push(`ProxyJump chain ${proxyJump} uses the first hop only`);
  }
  if (options.proxyCommand) {
    warnings.push("ProxyCommand is not applied yet");
  }

  let keyStatus: SshImportKeyStatus = "none";
  let privateKey = "";
  let identityPath: string | undefined;
  let authMethod: "password" | "key" = "password";

  for (const identity of options.identityFiles) {
    const resolved = expandSshPath(identity, io.homeDir, includeBase);
    identityPath = resolved;
    authMethod = "key";
    const loaded = await readKeyFile(io, resolved);
    keyStatus = loaded.status;
    privateKey = loaded.privateKey;
    if (loaded.status === "loaded") break;
    if (loaded.status === "encrypted") {
      warnings.push("IdentityFile is passphrase-protected; paste the key after import");
      break;
    }
    if (loaded.status === "invalid") {
      warnings.push(`IdentityFile is not a private key: ${resolved}`);
    } else {
      warnings.push(`Could not read IdentityFile ${resolved}`);
    }
  }

  const duplicate = existing.has(
    hostEndpointKey({ address, port, username }),
  );
  if (duplicate) warnings.push("Already in inventory");

  return {
    id: alias,
    name: alias,
    address,
    port,
    username,
    authMethod,
    privateKey,
    keyStatus,
    identityPath,
    proxyJump,
    warnings,
    duplicate,
  };
}

export async function previewSshConfigImport(
  sourcePath: string,
  items: InventoryItem[],
  io: SshImportIo,
): Promise<SshImportPreview> {
  const includeBase = dirname(sourcePath);
  const state: FlattenState = {
    blocks: [],
    warnings: [],
    seenFiles: new Set(),
  };

  await flattenFile(sourcePath, io, includeBase, state, 0);

  const aliases: string[] = [];
  for (const block of state.blocks) {
    if (block.kind !== "host") continue;
    for (const alias of concreteHostAliases(block.patterns)) {
      if (!aliases.includes(alias)) aliases.push(alias);
    }
  }

  const existing = existingHostKeys(items);
  const candidates: SshImportCandidate[] = [];
  for (const alias of aliases) {
    candidates.push(
      await candidateFromOptions(
        alias,
        optionsForAlias(alias, state.blocks),
        io,
        includeBase,
        existing,
      ),
    );
  }

  candidates.sort((a, b) => a.name.localeCompare(b.name));

  return {
    sourcePath,
    candidates,
    warnings: [...new Set(state.warnings)],
  };
}

export async function loadDefaultSshImportIo(): Promise<SshImportIo> {
  const homeDir = await fsHomeDir();
  let username = "user";
  try {
    username = (await invoke<string>("local_os_username")).trim() || "user";
  } catch {
    username = "user";
  }
  return {
    homeDir,
    username,
    readFile: (path) => invoke<string>("read_text_file", { path }),
  };
}

function firstProxyJumpHop(spec: string): string {
  return spec.split(",")[0]?.trim() ?? spec.trim();
}

function matchJumpHost(
  spec: string,
  hosts: HostItem[],
): HostItem | undefined {
  const hop = firstProxyJumpHop(spec).toLowerCase();
  const at = hop.lastIndexOf("@");
  const hostPort = at >= 0 ? hop.slice(at + 1) : hop;
  const hostName = hostPort.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  return hosts.find((host) => {
    if (host.name.trim().toLowerCase() === hop) return true;
    if (host.name.trim().toLowerCase() === hostName) return true;
    if (host.address.trim().toLowerCase() === hostName) return true;
    return false;
  });
}

export function buildSshImportItems(
  selected: SshImportCandidate[],
  existing: InventoryItem[] = [],
): InventoryItem[] {
  const groupId = createId();
  const now = Date.now();
  const group: InventoryItem = {
    id: groupId,
    kind: "group",
    name: "SSH config",
    parentId: null,
    createdAt: now,
  };

  const hosts: HostItem[] = selected
    .filter((candidate) => !candidate.duplicate)
    .map((candidate) => ({
      id: createId(),
      kind: "host",
      name: candidate.name,
      parentId: groupId,
      createdAt: now,
      address: candidate.address,
      port: candidate.port,
      username: candidate.username,
      authMethod: candidate.authMethod,
      password: "",
      privateKey: candidate.authMethod === "key" ? candidate.privateKey : "",
      proxyJump: candidate.proxyJump ?? null,
    }));

  const knownHosts = [
    ...existing.filter((item): item is HostItem => item.kind === "host"),
    ...hosts,
  ];
  const linked = hosts.map((host) => {
    if (!host.proxyJump) return host;
    const jump = matchJumpHost(host.proxyJump, knownHosts);
    if (!jump || jump.id === host.id) return host;
    return { ...host, jumpHostId: jump.id };
  });

  return [group, ...linked];
}
