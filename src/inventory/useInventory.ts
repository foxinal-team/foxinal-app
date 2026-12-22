import { useEffect, useRef, useState } from "react";
import { loadInventory } from "./store";
import { saveInventoryState } from "@/security/vault";
import {
  breadcrumbPath,
  canMoveItems,
  childrenOf,
  collectSubtreeIds,
  createId,
  findItem,
  nextCopyName,
  normalizeHostInput,
  normalizeIdentityInput,
  selectionMoveRoots,
  siblingNameExists,
  type HostInput,
  type HostItem,
  type Identity,
  type IdentityInput,
  type InventoryItem,
} from "./types";

export type SaveResult = { ok: true } | { ok: false; error: string };

export type MoveUndo = { id: string; previousParentId: string | null };

export type MoveItemsResult =
  | { ok: true; undos: MoveUndo[] }
  | { ok: false; error: string };

export function useInventory(
  vaultKey: CryptoKey | null = null,
  initialItems?: InventoryItem[],
  initialIdentities?: Identity[],
) {
  const [items, setItems] = useState<InventoryItem[]>(
    () => initialItems ?? loadInventory().items,
  );
  const [identities, setIdentities] = useState<Identity[]>(
    () => initialIdentities ?? loadInventory().identities,
  );
  const [currentGroupId, setCurrentGroupId] = useState<string | null>(null);
  const vaultKeyRef = useRef(vaultKey);
  vaultKeyRef.current = vaultKey;

  useEffect(() => {
    void saveInventoryState({ items, identities }, vaultKeyRef.current);
  }, [items, identities, vaultKey]);

  const currentChildren = childrenOf(items, currentGroupId);
  const breadcrumbs = breadcrumbPath(items, currentGroupId);
  const currentGroup = currentGroupId
    ? findItem(items, currentGroupId)
    : undefined;

  function createGroup(name: string): SaveResult {
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, error: "Enter a group name." };
    if (siblingNameExists(items, currentGroupId, trimmed)) {
      return {
        ok: false,
        error: "A group or host with this name already exists here.",
      };
    }

    const item: InventoryItem = {
      id: createId(),
      kind: "group",
      name: trimmed,
      parentId: currentGroupId,
      createdAt: Date.now(),
    };

    setItems((prev) => [...prev, item]);
    return { ok: true };
  }

  function applyIdentityToHostInput(input: HostInput): HostInput {
    const identityId = input.identityId?.trim();
    if (!identityId) return input;
    const identity = identities.find((item) => item.id === identityId);
    if (!identity) return { ...input, identityId: null };
    return {
      ...input,
      username: identity.username,
      authMethod: identity.authMethod,
      password: identity.password,
      privateKey: identity.privateKey,
      identityId,
    };
  }

  function createHost(input: HostInput): SaveResult {
    const withIdentity = applyIdentityToHostInput(input);
    const normalized = normalizeHostInput(withIdentity);
    if (!normalized) {
      return { ok: false, error: "Enter a valid address, username, and port." };
    }
    if (normalized.jumpHostId && normalized.jumpHostId === input.jumpHostId) {
      const jump = findItem(items, normalized.jumpHostId);
      if (!jump || jump.kind !== "host") {
        return { ok: false, error: "Jump host was not found." };
      }
    }
    if (siblingNameExists(items, currentGroupId, normalized.name)) {
      return {
        ok: false,
        error: "A group or host with this name already exists here.",
      };
    }

    const item: HostItem = {
      id: createId(),
      kind: "host",
      parentId: currentGroupId,
      createdAt: Date.now(),
      ...normalized,
    };

    setItems((prev) => [...prev, item]);
    return { ok: true };
  }

  function renameGroup(id: string, name: string): SaveResult {
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, error: "Enter a group name." };

    const target = findItem(items, id);
    if (!target || target.kind !== "group") {
      return { ok: false, error: "Group not found." };
    }
    if (siblingNameExists(items, target.parentId, trimmed, id)) {
      return {
        ok: false,
        error: "A group or host with this name already exists here.",
      };
    }

    setItems((prev) =>
      prev.map((item) =>
        item.id === id && item.kind === "group"
          ? { ...item, name: trimmed }
          : item,
      ),
    );
    return { ok: true };
  }

  function updateHost(id: string, input: HostInput): SaveResult {
    const withIdentity = applyIdentityToHostInput(input);
    const normalized = normalizeHostInput(withIdentity);
    if (!normalized) {
      return { ok: false, error: "Enter a valid address, username, and port." };
    }
    if (normalized.jumpHostId === id) {
      return { ok: false, error: "A host cannot jump through itself." };
    }
    if (normalized.jumpHostId) {
      const jump = findItem(items, normalized.jumpHostId);
      if (!jump || jump.kind !== "host") {
        return { ok: false, error: "Jump host was not found." };
      }
    }

    const target = findItem(items, id);
    if (!target || target.kind !== "host") {
      return { ok: false, error: "Host not found." };
    }
    if (siblingNameExists(items, target.parentId, normalized.name, id)) {
      return {
        ok: false,
        error: "A group or host with this name already exists here.",
      };
    }

    setItems((prev) =>
      prev.map((item) =>
        item.id === id && item.kind === "host"
          ? { ...item, ...normalized }
          : item,
      ),
    );
    return { ok: true };
  }

  function buildDuplicateHostInput(host: HostItem): HostInput {
    return {
      name: nextCopyName(items, host.parentId, host.name),
      address: host.address,
      port: host.port,
      username: host.username,
      authMethod: host.authMethod,
      password: host.password,
      privateKey: host.privateKey,
      identityId: host.identityId ?? null,
      jumpHostId: host.jumpHostId ?? null,
      proxyJump: host.proxyJump ?? null,
    };
  }

  function deleteGroup(id: string) {
    const target = findItem(items, id);
    if (!target || target.kind !== "group") return false;

    const removeIds = collectSubtreeIds(items, id);
    const viewingDeleted =
      currentGroupId !== null && removeIds.has(currentGroupId);

    setItems((prev) =>
      prev
        .filter((item) => !removeIds.has(item.id))
        .map((item) =>
          item.kind === "host" &&
          item.jumpHostId &&
          removeIds.has(item.jumpHostId)
            ? { ...item, jumpHostId: null }
            : item,
        ),
    );

    if (viewingDeleted) {
      setCurrentGroupId(target.parentId);
    }

    return true;
  }

  function deleteHost(id: string) {
    const target = findItem(items, id);
    if (!target || target.kind !== "host") return false;

    setItems((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item) =>
          item.kind === "host" && item.jumpHostId === id
            ? { ...item, jumpHostId: null }
            : item,
        ),
    );
    return true;
  }

  function moveItems(
    itemIds: readonly string[],
    newParentId: string | null,
  ): MoveItemsResult {
    const check = canMoveItems(items, itemIds, newParentId);
    if (!check.ok) return check;

    const roots = selectionMoveRoots(items, itemIds).filter(
      (id) => findItem(items, id)?.parentId !== newParentId,
    );
    const undos: MoveUndo[] = roots.map((id) => ({
      id,
      previousParentId: findItem(items, id)?.parentId ?? null,
    }));
    const rootSet = new Set(roots);

    setItems((prev) =>
      prev.map((item) =>
        rootSet.has(item.id) ? { ...item, parentId: newParentId } : item,
      ),
    );
    return { ok: true, undos };
  }

  function moveItem(itemId: string, newParentId: string | null): SaveResult {
    const result = moveItems([itemId], newParentId);
    if (!result.ok) return result;
    return { ok: true };
  }

  function openGroup(id: string) {
    setCurrentGroupId(id);
  }

  function replaceItems(next: InventoryItem[]) {
    setItems(next);
  }

  function replaceIdentities(next: Identity[]) {
    setIdentities(next);
  }

  function createIdentity(input: IdentityInput): SaveResult {
    const normalized = normalizeIdentityInput(input);
    if (!normalized) {
      return { ok: false, error: "Enter a name, username, and credentials." };
    }
    if (
      identities.some(
        (item) => item.name.trim().toLowerCase() === normalized.name.toLowerCase(),
      )
    ) {
      return { ok: false, error: "An identity with this name already exists." };
    }
    const identity: Identity = {
      id: createId(),
      createdAt: Date.now(),
      ...normalized,
    };
    setIdentities((prev) => [...prev, identity]);
    return { ok: true };
  }

  function updateIdentity(id: string, input: IdentityInput): SaveResult {
    const normalized = normalizeIdentityInput(input);
    if (!normalized) {
      return { ok: false, error: "Enter a name, username, and credentials." };
    }
    const target = identities.find((item) => item.id === id);
    if (!target) return { ok: false, error: "Identity not found." };
    if (
      identities.some(
        (item) =>
          item.id !== id &&
          item.name.trim().toLowerCase() === normalized.name.toLowerCase(),
      )
    ) {
      return { ok: false, error: "An identity with this name already exists." };
    }
    setIdentities((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...normalized } : item)),
    );
    setItems((prev) =>
      prev.map((item) =>
        item.kind === "host" && item.identityId === id
          ? {
              ...item,
              username: normalized.username,
              authMethod: normalized.authMethod,
              password: normalized.password,
              privateKey: normalized.privateKey,
            }
          : item,
      ),
    );
    return { ok: true };
  }

  function deleteIdentity(id: string) {
    setIdentities((prev) => prev.filter((item) => item.id !== id));
    setItems((prev) =>
      prev.map((item) =>
        item.kind === "host" && item.identityId === id
          ? { ...item, identityId: null }
          : item,
      ),
    );
    return true;
  }

  function goToRoot() {
    setCurrentGroupId(null);
  }

  function goToGroup(id: string | null) {
    if (id === null) {
      goToRoot();
      return;
    }
    openGroup(id);
  }

  return {
    items,
    identities,
    currentGroupId,
    currentGroup,
    currentChildren,
    breadcrumbs,
    createGroup,
    createHost,
    renameGroup,
    updateHost,
    buildDuplicateHostInput,
    deleteGroup,
    deleteHost,
    moveItem,
    moveItems,
    replaceItems,
    replaceIdentities,
    createIdentity,
    updateIdentity,
    deleteIdentity,
    openGroup,
    goToRoot,
    goToGroup,
  };
}
