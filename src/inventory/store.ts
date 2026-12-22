import {
  emptyInventory,
  INVENTORY_STORAGE_KEY,
  DEFAULT_SSH_PORT,
  type GroupItem,
  type HostAuthMethod,
  type HostItem,
  type Identity,
  type InventoryItem,
  type InventoryState,
} from "./types";

function isAuthMethod(value: unknown): value is HostAuthMethod {
  return value === "password" || value === "key";
}

function normalizeItem(raw: unknown): InventoryItem | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;

  if (typeof item.id !== "string") return null;
  if (typeof item.name !== "string") return null;
  if (!(item.parentId === null || typeof item.parentId === "string")) return null;

  const createdAt =
    typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
      ? item.createdAt
      : Date.now();

  if (item.kind === "group") {
    const group: GroupItem = {
      id: item.id,
      kind: "group",
      name: item.name,
      parentId: item.parentId,
      createdAt,
    };
    return group;
  }

  if (item.kind === "host") {
    const portRaw = item.port;
    const port =
      typeof portRaw === "number" && Number.isInteger(portRaw)
        ? portRaw
        : DEFAULT_SSH_PORT;

    const host: HostItem = {
      id: item.id,
      kind: "host",
      name: item.name,
      parentId: item.parentId,
      createdAt,
      address: typeof item.address === "string" ? item.address : "",
      port: port >= 1 && port <= 65535 ? port : DEFAULT_SSH_PORT,
      username: typeof item.username === "string" ? item.username : "",
      authMethod: isAuthMethod(item.authMethod) ? item.authMethod : "password",
      password: typeof item.password === "string" ? item.password : "",
      privateKey: typeof item.privateKey === "string" ? item.privateKey : "",
      identityId:
        typeof item.identityId === "string" && item.identityId.trim()
          ? item.identityId.trim()
          : null,
      jumpHostId:
        typeof item.jumpHostId === "string" && item.jumpHostId.trim()
          ? item.jumpHostId.trim()
          : null,
      proxyJump:
        typeof item.proxyJump === "string" && item.proxyJump.trim()
          ? item.proxyJump.trim()
          : null,
    };
    return host;
  }

  return null;
}

function normalizeIdentity(raw: unknown): Identity | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== "string" || !item.id.trim()) return null;
  if (typeof item.name !== "string" || !item.name.trim()) return null;
  if (typeof item.username !== "string" || !item.username.trim()) return null;
  const createdAt =
    typeof item.createdAt === "number" && Number.isFinite(item.createdAt)
      ? item.createdAt
      : Date.now();
  return {
    id: item.id,
    name: item.name.trim(),
    username: item.username.trim(),
    authMethod: isAuthMethod(item.authMethod) ? item.authMethod : "password",
    password: typeof item.password === "string" ? item.password : "",
    privateKey: typeof item.privateKey === "string" ? item.privateKey : "",
    createdAt,
  };
}

export function normalizeIdentities(raw: unknown): Identity[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeIdentity)
    .filter((item): item is Identity => item !== null);
}

export function normalizeInventoryItems(rawItems: unknown[]): InventoryItem[] {
  return rawItems
    .map(normalizeItem)
    .filter((item): item is InventoryItem => item !== null);
}

export function normalizeInventoryState(parsed: unknown): InventoryState {
  if (!parsed || typeof parsed !== "object") return emptyInventory();
  const state = parsed as Partial<InventoryState>;
  if (!Array.isArray(state.items)) return emptyInventory();
  return {
    items: normalizeInventoryItems(state.items),
    identities: normalizeIdentities(state.identities),
  };
}

export function loadInventory(): InventoryState {
  try {
    const raw = localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return emptyInventory();
    return normalizeInventoryState(JSON.parse(raw));
  } catch {
    return emptyInventory();
  }
}

export function saveInventory(state: InventoryState) {
  localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(state));
}
