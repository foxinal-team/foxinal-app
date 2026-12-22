import {
  badgeSearchKeywords,
  type DetectedCloudBadge,
  type DetectedOsBadge,
  type HostCloudBadge,
  type HostOsBadge,
} from "@/inventory/badges";

export type InventoryKind = "group" | "host";
export type HostAuthMethod = "password" | "key";

export type Identity = {
  id: string;
  name: string;
  username: string;
  authMethod: HostAuthMethod;
  password: string;
  privateKey: string;
  createdAt: number;
};

export type IdentityInput = {
  name: string;
  username: string;
  authMethod: HostAuthMethod;
  password: string;
  privateKey: string;
};

export type HostConfig = {
  address: string;
  port: number;
  username: string;
  authMethod: HostAuthMethod;
  password: string;
  privateKey: string;
  /** Reusable identity; when set, connect uses the identity credentials. */
  identityId?: string | null;
  /** Inventory host used as a single-hop ProxyJump / bastion. */
  jumpHostId?: string | null;
  /** Raw OpenSSH ProxyJump spec kept from import when the jump is not linked yet. */
  proxyJump?: string | null;
  osBadge?: HostOsBadge;
  cloudBadge?: HostCloudBadge;
  detectedOs?: DetectedOsBadge;
  detectedCloud?: DetectedCloudBadge;
};

export type GroupItem = {
  id: string;
  kind: "group";
  name: string;
  parentId: string | null;
  createdAt: number;
};

export type HostItem = {
  id: string;
  kind: "host";
  name: string;
  parentId: string | null;
  createdAt: number;
} & HostConfig;

export type InventoryItem = GroupItem | HostItem;

export type InventoryState = {
  items: InventoryItem[];
  identities: Identity[];
};

export type HostInput = {
  name: string;
  address: string;
  port: number;
  username: string;
  authMethod: HostAuthMethod;
  password: string;
  privateKey: string;
  identityId?: string | null;
  jumpHostId?: string | null;
  proxyJump?: string | null;
  osBadge?: HostOsBadge;
  cloudBadge?: HostCloudBadge;
  detectedOs?: DetectedOsBadge;
  detectedCloud?: DetectedCloudBadge;
};

export const DEFAULT_SSH_PORT = 22;

export const INVENTORY_STORAGE_KEY = "foxinal-inventory";

export function createId(): string {
  return crypto.randomUUID();
}

export function emptyInventory(): InventoryState {
  return { items: [], identities: [] };
}

export function defaultIdentityInput(): IdentityInput {
  return {
    name: "",
    username: "",
    authMethod: "password",
    password: "",
    privateKey: "",
  };
}

export function defaultHostInput(): HostInput {
  return {
    name: "",
    address: "",
    port: DEFAULT_SSH_PORT,
    username: "",
    authMethod: "password",
    password: "",
    privateKey: "",
  };
}

export function hostInputFromItem(host: HostItem): HostInput {
  return {
    name: host.name,
    address: host.address,
    port: host.port,
    username: host.username,
    authMethod: host.authMethod,
    password: host.password,
    privateKey: host.privateKey,
    ...(host.osBadge ? { osBadge: host.osBadge } : {}),
    ...(host.cloudBadge ? { cloudBadge: host.cloudBadge } : {}),
    ...(host.detectedOs ? { detectedOs: host.detectedOs } : {}),
    ...(host.detectedCloud ? { detectedCloud: host.detectedCloud } : {}),
    identityId: host.identityId ?? null,
    jumpHostId: host.jumpHostId ?? null,
    proxyJump: host.proxyJump ?? null,
  };
}

export function hostSummary(host: HostItem): string {
  const endpoint =
    host.port === DEFAULT_SSH_PORT
      ? host.address
      : `${host.address}:${host.port}`;
  if (host.username.trim()) return `${host.username}@${endpoint}`;
  return endpoint;
}

export function childrenOf(
  items: InventoryItem[],
  parentId: string | null,
): InventoryItem[] {
  return items
    .filter((item) => item.parentId === parentId)
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "group" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export function findItem(
  items: InventoryItem[],
  id: string,
): InventoryItem | undefined {
  return items.find((item) => item.id === id);
}

export function breadcrumbPath(
  items: InventoryItem[],
  groupId: string | null,
): InventoryItem[] {
  if (!groupId) return [];

  const path: InventoryItem[] = [];
  let current = findItem(items, groupId);

  while (current && current.kind === "group") {
    path.unshift(current);
    current = current.parentId ? findItem(items, current.parentId) : undefined;
  }

  return path;
}

/** Root id plus every nested child (groups and hosts). */
export function collectSubtreeIds(
  items: InventoryItem[],
  rootId: string,
): Set<string> {
  const ids = new Set<string>([rootId]);
  let grew = true;

  while (grew) {
    grew = false;
    for (const item of items) {
      if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) {
        ids.add(item.id);
        grew = true;
      }
    }
  }

  return ids;
}

/** True if item lives under `rootId` (or anywhere when root is null). */
export function isDescendantOf(
  items: InventoryItem[],
  item: InventoryItem,
  rootId: string | null,
): boolean {
  if (rootId === null) return true;

  let parentId = item.parentId;
  while (parentId) {
    if (parentId === rootId) return true;
    parentId = findItem(items, parentId)?.parentId ?? null;
  }
  return false;
}

/**
 * Path label relative to the folder being browsed.
 * Returns null when the item is a direct child of `fromGroupId`.
 */
export function relativeLocationLabel(
  items: InventoryItem[],
  item: InventoryItem,
  fromGroupId: string | null,
): string | null {
  if (item.parentId === fromGroupId) return null;

  const parentPath = breadcrumbPath(items, item.parentId);
  if (fromGroupId === null) {
    const label = parentPath.map((group) => group.name).join(" / ");
    return label || null;
  }

  const anchor = parentPath.findIndex((group) => group.id === fromGroupId);
  const relative =
    anchor === -1 ? parentPath : parentPath.slice(anchor + 1);
  const label = relative.map((group) => group.name).join(" / ");
  return label || null;
}

export function matchesInventorySearch(
  item: InventoryItem,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  if (item.name.toLowerCase().includes(needle)) return true;
  if (item.kind !== "host") return false;
  return (
    hostSummary(item).toLowerCase().includes(needle) ||
    item.address.toLowerCase().includes(needle) ||
    item.username.toLowerCase().includes(needle) ||
    badgeSearchKeywords(item).includes(needle)
  );
}

export function normalizeIdentityInput(input: IdentityInput): IdentityInput | null {
  const name = input.name.trim();
  const username = input.username.trim();
  if (!name || !username) return null;
  const authMethod = input.authMethod === "key" ? "key" : "password";
  if (authMethod === "key" && !input.privateKey.trim()) return null;
  return {
    name,
    username,
    authMethod,
    password: authMethod === "password" ? input.password : "",
    privateKey: authMethod === "key" ? input.privateKey.trim() : "",
  };
}

export function normalizeHostInput(input: HostInput): HostInput | null {
  const name = input.name.trim() || input.address.trim();
  const address = input.address.trim();
  const username = input.username.trim();
  const port = Number(input.port);
  const identityId =
    typeof input.identityId === "string" && input.identityId.trim()
      ? input.identityId.trim()
      : null;
  const jumpHostId =
    typeof input.jumpHostId === "string" && input.jumpHostId.trim()
      ? input.jumpHostId.trim()
      : null;
  const proxyJump =
    typeof input.proxyJump === "string" && input.proxyJump.trim()
      ? input.proxyJump.trim()
      : null;

  if (!address) return null;
  if (!username && !identityId) return null;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  return {
    name,
    address,
    port,
    username,
    authMethod: input.authMethod === "key" ? "key" : "password",
    password: input.authMethod === "password" ? input.password : "",
    privateKey: input.authMethod === "key" ? input.privateKey.trim() : "",
    identityId,
    jumpHostId,
    proxyJump,
    ...(input.osBadge ? { osBadge: input.osBadge } : {}),
    ...(input.cloudBadge ? { cloudBadge: input.cloudBadge } : {}),
    ...(input.detectedOs ? { detectedOs: input.detectedOs } : {}),
    ...(input.detectedCloud ? { detectedCloud: input.detectedCloud } : {}),
  };
}

/** True if any sibling (group or host) under the same parent already uses this name. */
export function siblingNameExists(
  items: InventoryItem[],
  parentId: string | null,
  name: string,
  excludeId?: string,
): boolean {
  const needle = name.trim().toLowerCase();
  if (!needle) return false;
  return items.some(
    (item) =>
      item.parentId === parentId &&
      item.id !== excludeId &&
      item.name.trim().toLowerCase() === needle,
  );
}

export function nextCopyName(
  items: InventoryItem[],
  parentId: string | null,
  baseName: string,
): string {
  const root = baseName.trim() || "Untitled";
  const first = `${root} copy`;
  if (!siblingNameExists(items, parentId, first)) return first;

  let n = 2;
  while (siblingNameExists(items, parentId, `${root} copy ${n}`)) {
    n += 1;
  }
  return `${root} copy ${n}`;
}

export type MoveResult = { ok: true } | { ok: false; error: string };

/**
 * Top-level ids in a multi-selection: skips items whose ancestor is also
 * selected (moving the parent carries nested selected children).
 */
export function selectionMoveRoots(
  items: InventoryItem[],
  selectedIds: readonly string[],
): string[] {
  const set = new Set(selectedIds);
  const roots: string[] = [];
  for (const id of selectedIds) {
    const item = findItem(items, id);
    if (!item) continue;
    let parentId = item.parentId;
    let nested = false;
    while (parentId) {
      if (set.has(parentId)) {
        nested = true;
        break;
      }
      parentId = findItem(items, parentId)?.parentId ?? null;
    }
    if (!nested) roots.push(id);
  }
  return roots;
}

/** Whether `itemId` can be reparented under `newParentId` (null = inventory root). */
export function canMoveItem(
  items: InventoryItem[],
  itemId: string,
  newParentId: string | null,
): MoveResult {
  return canMoveItems(items, [itemId], newParentId);
}

/** Whether all move-roots in `itemIds` can be reparented under `newParentId`. */
export function canMoveItems(
  items: InventoryItem[],
  itemIds: readonly string[],
  newParentId: string | null,
): MoveResult {
  if (itemIds.length === 0) {
    return { ok: false, error: "Nothing to move." };
  }
  for (const id of itemIds) {
    if (!findItem(items, id)) {
      return { ok: false, error: "Item not found." };
    }
  }

  const roots = selectionMoveRoots(items, itemIds);
  if (roots.length === 0) {
    return { ok: false, error: "Nothing to move." };
  }

  const toMove = roots.filter(
    (id) => findItem(items, id)?.parentId !== newParentId,
  );
  if (toMove.length === 0) {
    return { ok: false, error: "Already in that folder." };
  }

  const rootSet = new Set(toMove);
  const seenNames = new Set<string>();

  for (const id of toMove) {
    const item = findItem(items, id);
    if (!item) return { ok: false, error: "Item not found." };

    if (newParentId !== null) {
      const parent = findItem(items, newParentId);
      if (!parent || parent.kind !== "group") {
        return { ok: false, error: "Drop onto a group or breadcrumb." };
      }
      if (item.kind === "group") {
        const subtree = collectSubtreeIds(items, item.id);
        if (subtree.has(newParentId)) {
          return {
            ok: false,
            error:
              "Can't move a group into itself or one of its nested groups.",
          };
        }
      }
    }

    const key = item.name.trim().toLowerCase();
    if (seenNames.has(key)) {
      return {
        ok: false,
        error: "Selected items share the same name.",
      };
    }
    seenNames.add(key);

    const clash = items.some(
      (other) =>
        other.parentId === newParentId &&
        !rootSet.has(other.id) &&
        other.name.trim().toLowerCase() === key,
    );
    if (clash) {
      return {
        ok: false,
        error: "A group or host with this name already exists there.",
      };
    }
  }

  return { ok: true };
}
