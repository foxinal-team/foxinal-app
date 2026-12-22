import type { HostItem, Identity, InventoryItem } from "@/inventory/types";
import { findItem } from "@/inventory/types";
import { resolveHostForConnect } from "@/inventory/connect";
import {
  createLeaf,
  type SessionTab,
  type TerminalLayoutNode,
  type TerminalSession,
} from "@/lib/sessions";

export const LAST_SESSION_KEY = "foxinal-last-session";

type StoredSession =
  | { kind: "local" }
  | { kind: "ssh"; hostId: string };

type StoredLeaf = {
  type: "leaf";
  id: string;
  session: StoredSession;
  title: string;
  subtitle: string;
};

type StoredSplit = {
  type: "split";
  id: string;
  direction: "vertical" | "horizontal";
  ratio: number;
  children: [StoredLayout, StoredLayout];
};

type StoredLayout = StoredLeaf | StoredSplit;

type StoredTab = {
  id: string;
  title: string;
  subtitle: string;
  activePaneId: string;
  session: StoredSession;
  layout: StoredLayout;
};

export type LastSessionSnapshot = {
  version: 1;
  view: "dashboard" | "session" | "sftp" | "tunnels" | "keys";
  activeTabId: string | null;
  tabs: StoredTab[];
  sftpLeftHostId: string | null;
  sftpRightHostId: string | null;
};

function storeSession(session: TerminalSession): StoredSession {
  if (session.kind === "local") return { kind: "local" };
  return { kind: "ssh", hostId: session.host.id };
}

function storeLayout(node: TerminalLayoutNode): StoredLayout {
  if (node.type === "leaf") {
    return {
      type: "leaf",
      id: node.id,
      session: storeSession(node.session),
      title: node.title,
      subtitle: node.subtitle,
    };
  }
  return {
    type: "split",
    id: node.id,
    direction: node.direction,
    ratio: node.ratio,
    children: [storeLayout(node.children[0]), storeLayout(node.children[1])],
  };
}

export function buildLastSessionSnapshot(input: {
  view: LastSessionSnapshot["view"];
  activeTabId: string | null;
  tabs: SessionTab[];
  sftpLeftHostId: string | null;
  sftpRightHostId: string | null;
}): LastSessionSnapshot {
  return {
    version: 1,
    view: input.view,
    activeTabId: input.activeTabId,
    tabs: input.tabs.map((tab) => ({
      id: tab.id,
      title: tab.title,
      subtitle: tab.subtitle,
      activePaneId: tab.activePaneId,
      session: storeSession(tab.session),
      layout: storeLayout(tab.layout),
    })),
    sftpLeftHostId: input.sftpLeftHostId,
    sftpRightHostId: input.sftpRightHostId,
  };
}

export function saveLastSession(snapshot: LastSessionSnapshot) {
  try {
    localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota / private mode failures.
  }
}

export function loadLastSession(): LastSessionSnapshot | null {
  try {
    const raw = localStorage.getItem(LAST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LastSessionSnapshot;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.tabs)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function restoreSession(
  session: StoredSession,
  items: InventoryItem[],
  identities: Identity[],
): TerminalSession | null {
  if (session.kind === "local") return { kind: "local" };
  const host = findItem(items, session.hostId);
  if (!host || host.kind !== "host") return null;
  const resolved = resolveHostForConnect(host, items, identities);
  if (!resolved.ok) return null;
  return { kind: "ssh", host: resolved.value.host, jump: resolved.value.jump };
}

function restoreLayout(
  node: StoredLayout,
  items: InventoryItem[],
  identities: Identity[],
): TerminalLayoutNode | null {
  if (node.type === "leaf") {
    const session = restoreSession(node.session, items, identities);
    if (!session) return null;
    return { ...createLeaf(session), id: node.id };
  }
  const left = restoreLayout(node.children[0], items, identities);
  const right = restoreLayout(node.children[1], items, identities);
  if (!left) return right;
  if (!right) return left;
  return {
    type: "split",
    id: node.id,
    direction: node.direction,
    ratio: node.ratio,
    children: [left, right],
  };
}

export function restoreSessionTabs(
  snapshot: LastSessionSnapshot,
  items: InventoryItem[],
  identities: Identity[],
): { tabs: SessionTab[]; activeTabId: string | null } {
  const tabs: SessionTab[] = [];
  for (const stored of snapshot.tabs) {
    const layout = restoreLayout(stored.layout, items, identities);
    if (!layout) continue;
    const session = restoreSession(stored.session, items, identities);
    if (!session) continue;
    tabs.push({
      id: stored.id,
      title: stored.title,
      subtitle: stored.subtitle,
      activePaneId: stored.activePaneId,
      session,
      layout,
    });
  }
  const activeTabId =
    snapshot.activeTabId && tabs.some((tab) => tab.id === snapshot.activeTabId)
      ? snapshot.activeTabId
      : (tabs[0]?.id ?? null);
  return { tabs, activeTabId };
}

export function findHostById(
  items: InventoryItem[],
  id: string | null,
): HostItem | null {
  if (!id) return null;
  const item = findItem(items, id);
  return item && item.kind === "host" ? item : null;
}
