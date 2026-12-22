import { invoke } from "@tauri-apps/api/core";
import type { HostItem } from "@/inventory/types";
import {
  collectLeaves,
  type SessionTab,
  type TerminalLayoutNode,
  type TerminalSession,
} from "./sessions";

export const POPOUT_STORAGE_PREFIX = "foxinal-popout-tab-";
export const REATTACH_EVENT = "foxinal:reattach-session";

export type PopoutParams = {
  isPopout: boolean;
  tabId: string | null;
  kind: "terminal" | "sftp";
};

export type ReattachPayload = {
  tabId: string;
  tab?: SessionTab;
};

/** Host secrets kept in Rust memory for detached windows — never written to localStorage. */
export type PopoutHostSecret = {
  hostId: string;
  password: string;
  privateKey: string;
};

export function buildPopoutUrl(
  tabId: string,
  kind: "terminal" | "sftp" = "terminal",
): string {
  const params = new URLSearchParams({
    popout: "true",
    tabId,
    kind,
  });
  return `/?${params.toString()}`;
}

export function parsePopoutParams(search: string): PopoutParams {
  const query = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const isPopout = query.get("popout") === "true";
  const tabId = query.get("tabId") || null;
  const rawKind = query.get("kind");
  const kind = rawKind === "sftp" ? "sftp" : "terminal";

  return {
    isPopout,
    tabId,
    kind,
  };
}

function redactHost(host: HostItem): HostItem {
  return { ...host, password: "", privateKey: "" };
}

function redactSession(session: TerminalSession): TerminalSession {
  if (session.kind !== "ssh") return session;
  return {
    kind: "ssh",
    host: redactHost(session.host),
    jump: session.jump ? redactHost(session.jump) : null,
  };
}

function redactLayout(node: TerminalLayoutNode): TerminalLayoutNode {
  if (node.type === "leaf") {
    return { ...node, session: redactSession(node.session) };
  }
  return {
    ...node,
    children: [redactLayout(node.children[0]), redactLayout(node.children[1])],
  };
}

/** Strip credentials before any disk persistence. */
export function redactSessionTab(tab: SessionTab): SessionTab {
  return {
    ...tab,
    session: redactSession(tab.session),
    layout: redactLayout(tab.layout),
  };
}

export function extractPopoutSecrets(tab: SessionTab): PopoutHostSecret[] {
  const byId = new Map<string, PopoutHostSecret>();
  for (const leaf of collectLeaves(tab.layout)) {
    if (leaf.session.kind !== "ssh") continue;
    const host = leaf.session.host;
    if (host.password || host.privateKey) {
      byId.set(host.id, {
        hostId: host.id,
        password: host.password,
        privateKey: host.privateKey,
      });
    }
    const jump = leaf.session.jump;
    if (jump && (jump.password || jump.privateKey)) {
      byId.set(jump.id, {
        hostId: jump.id,
        password: jump.password,
        privateKey: jump.privateKey,
      });
    }
  }
  if (tab.session.kind === "ssh") {
    const host = tab.session.host;
    if (host.password || host.privateKey) {
      byId.set(host.id, {
        hostId: host.id,
        password: host.password,
        privateKey: host.privateKey,
      });
    }
    const jump = tab.session.jump;
    if (jump && (jump.password || jump.privateKey)) {
      byId.set(jump.id, {
        hostId: jump.id,
        password: jump.password,
        privateKey: jump.privateKey,
      });
    }
  }
  return Array.from(byId.values());
}

function applySecretsToHost(
  host: HostItem,
  secrets: Map<string, PopoutHostSecret>,
): HostItem {
  const secret = secrets.get(host.id);
  if (!secret) return host;
  return {
    ...host,
    password: secret.password,
    privateKey: secret.privateKey,
  };
}

function applySecretsToSession(
  session: TerminalSession,
  secrets: Map<string, PopoutHostSecret>,
): TerminalSession {
  if (session.kind !== "ssh") return session;
  return {
    kind: "ssh",
    host: applySecretsToHost(session.host, secrets),
    jump: session.jump ? applySecretsToHost(session.jump, secrets) : null,
  };
}

function applySecretsToLayout(
  node: TerminalLayoutNode,
  secrets: Map<string, PopoutHostSecret>,
): TerminalLayoutNode {
  if (node.type === "leaf") {
    return {
      ...node,
      session: applySecretsToSession(node.session, secrets),
    };
  }
  return {
    ...node,
    children: [
      applySecretsToLayout(node.children[0], secrets),
      applySecretsToLayout(node.children[1], secrets),
    ],
  };
}

export function applyPopoutSecrets(
  tab: SessionTab,
  secrets: PopoutHostSecret[],
): SessionTab {
  const map = new Map(secrets.map((s) => [s.hostId, s]));
  return {
    ...tab,
    session: applySecretsToSession(tab.session, map),
    layout: applySecretsToLayout(tab.layout, map),
  };
}

async function storePopoutSecrets(
  tabId: string,
  secrets: PopoutHostSecret[],
): Promise<void> {
  try {
    await invoke("store_popout_secrets", { tabId, secrets });
  } catch {
    // Outside Tauri (browser preview) secrets stay in-memory only via event payload.
  }
}

async function fetchPopoutSecrets(tabId: string): Promise<PopoutHostSecret[]> {
  try {
    const secrets = await invoke<PopoutHostSecret[] | null>("get_popout_secrets", {
      tabId,
    });
    return Array.isArray(secrets) ? secrets : [];
  } catch {
    return [];
  }
}

export async function clearPopoutSecrets(tabId: string): Promise<void> {
  try {
    await invoke("clear_popout_secrets", { tabId });
  } catch {
    // ignore
  }
}

export async function clearAllPopoutSecrets(): Promise<void> {
  try {
    await invoke("clear_all_popout_secrets");
  } catch {
    // ignore
  }
}

export function savePopoutTabData(tabId: string, tab: SessionTab): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const safe = redactSessionTab(tab);
    window.localStorage.setItem(
      `${POPOUT_STORAGE_PREFIX}${tabId}`,
      JSON.stringify(safe),
    );
  } catch (err) {
    console.error("Failed to save popout tab data:", err);
  }
  // Only refresh Rust secrets when the in-memory tab still has credentials
  // (redacted re-saves must not wipe the store).
  const secrets = extractPopoutSecrets(tab);
  if (secrets.length > 0) {
    void storePopoutSecrets(tabId, secrets);
  }
}

export function loadPopoutTabData(tabId: string): SessionTab | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${POPOUT_STORAGE_PREFIX}${tabId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionTab;
    if (!parsed || typeof parsed !== "object" || !parsed.id || !parsed.layout) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Load redacted tab metadata and rehydrate secrets from Rust memory. */
export async function loadPopoutTabDataHydrated(
  tabId: string,
): Promise<SessionTab | null> {
  const tab = loadPopoutTabData(tabId);
  if (!tab) return null;
  const secrets = await fetchPopoutSecrets(tabId);
  if (secrets.length === 0) return tab;
  return applyPopoutSecrets(tab, secrets);
}

export function clearPopoutTabData(tabId: string): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.removeItem(`${POPOUT_STORAGE_PREFIX}${tabId}`);
  } catch {
    // Ignore cleanup errors
  }
  void clearPopoutSecrets(tabId);
}

export function clearAllPopoutTabData(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(POPOUT_STORAGE_PREFIX)) keys.push(key);
    }
    for (const key of keys) window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
  void clearAllPopoutSecrets();
}

export async function openDetachedWindow(
  tab: SessionTab,
  kind: "terminal" | "sftp" = "terminal",
): Promise<void> {
  await storePopoutSecrets(tab.id, extractPopoutSecrets(tab));
  savePopoutTabData(tab.id, tab);
  const label = `popout-${tab.id}`;
  const title = `${tab.title} — Foxinal`;
  const url = buildPopoutUrl(tab.id, kind);

  await invoke("open_detached_window", {
    label,
    title,
    url,
  });
}

export async function focusDetachedWindow(tabId: string): Promise<void> {
  const label = `popout-${tabId}`;
  await invoke("focus_window", { label });
}

export async function closeDetachedWindow(tabId: string): Promise<void> {
  const label = `popout-${tabId}`;
  await invoke("close_window", { label });
}

/** Close every popout window and wipe popout metadata + in-memory secrets. */
export async function lockDetachedSessions(): Promise<void> {
  clearAllPopoutTabData();
  try {
    await invoke("close_all_popout_windows");
  } catch {
    // Outside Tauri or no popouts open.
  }
}
