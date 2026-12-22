import { findItem, type HostItem, type Identity, type InventoryItem } from "./types";

export type ResolvedConnect = {
  host: HostItem;
  jump: HostItem | null;
};

function overlayIdentity(host: HostItem, identities: Identity[]): HostItem {
  const identityId = host.identityId?.trim();
  if (!identityId) return host;
  const identity = identities.find((item) => item.id === identityId);
  if (!identity) return host;
  return {
    ...host,
    username: identity.username,
    authMethod: identity.authMethod,
    password: identity.password,
    privateKey: identity.privateKey,
  };
}

function parseProxyJumpSpec(spec: string): {
  username?: string;
  address: string;
  port: number;
} | null {
  const first = spec.split(",")[0]?.trim() ?? "";
  if (!first || first.toLowerCase() === "none") return null;
  const at = first.lastIndexOf("@");
  const username = at >= 0 ? first.slice(0, at).trim() : undefined;
  const hostPort = at >= 0 ? first.slice(at + 1).trim() : first;
  if (!hostPort) return null;

  if (hostPort.startsWith("[")) {
    const end = hostPort.indexOf("]");
    if (end <= 1) return null;
    const address = hostPort.slice(1, end);
    const rest = hostPort.slice(end + 1);
    const port = rest.startsWith(":") ? Number(rest.slice(1)) : 22;
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { username, address, port };
  }

  const colon = hostPort.lastIndexOf(":");
  if (colon > 0 && hostPort.indexOf(":") === colon) {
    const address = hostPort.slice(0, colon);
    const port = Number(hostPort.slice(colon + 1));
    if (!address || !Number.isInteger(port) || port < 1 || port > 65535) {
      return null;
    }
    return { username, address, port };
  }

  return { username, address: hostPort, port: 22 };
}

function findJumpHost(
  items: InventoryItem[],
  dest: HostItem,
): HostItem | null {
  if (dest.jumpHostId) {
    const linked = findItem(items, dest.jumpHostId);
    if (linked && linked.kind === "host" && linked.id !== dest.id) return linked;
  }

  const spec = dest.proxyJump?.trim();
  if (!spec) return null;
  const parsed = parseProxyJumpSpec(spec);
  if (!parsed) return null;

  const hosts = items.filter((item): item is HostItem => item.kind === "host");
  const byName = hosts.find(
    (host) =>
      host.id !== dest.id &&
      host.name.trim().toLowerCase() === spec.toLowerCase(),
  );
  if (byName) return byName;

  return (
    hosts.find((host) => {
      if (host.id === dest.id) return false;
      if (host.address !== parsed.address || host.port !== parsed.port) return false;
      if (parsed.username && host.username !== parsed.username) return false;
      return true;
    }) ?? null
  );
}

export function resolveHostForConnect(
  host: HostItem,
  items: InventoryItem[],
  identities: Identity[],
): { ok: true; value: ResolvedConnect } | { ok: false; error: string } {
  const resolved = overlayIdentity(host, identities);
  if (!resolved.username.trim()) {
    return { ok: false, error: "This host is missing a username." };
  }
  if (resolved.authMethod === "key" && !resolved.privateKey.trim()) {
    return { ok: false, error: "This host is missing a private key." };
  }

  const wantsJump = Boolean(host.jumpHostId || host.proxyJump);
  if (!wantsJump) {
    return { ok: true, value: { host: resolved, jump: null } };
  }

  const jumpRaw = findJumpHost(items, host);
  if (!jumpRaw) {
    return {
      ok: false,
      error:
        "Jump host is missing. Add the bastion to inventory and link it on this host.",
    };
  }
  if (jumpRaw.id === host.id) {
    return { ok: false, error: "A host cannot jump through itself." };
  }

  const jump = overlayIdentity(jumpRaw, identities);
  if (!jump.username.trim()) {
    return { ok: false, error: "The jump host is missing a username." };
  }
  if (jump.authMethod === "key" && !jump.privateKey.trim()) {
    return { ok: false, error: "The jump host is missing a private key." };
  }

  return { ok: true, value: { host: resolved, jump } };
}

export function jumpInvokeFields(jump: HostItem | null): Record<string, unknown> {
  if (!jump) return {};
  return {
    jumpAddress: jump.address,
    jumpPort: jump.port,
    jumpUsername: jump.username,
    jumpAuthMethod: jump.authMethod,
    jumpPassword: jump.password,
    jumpPrivateKey: jump.privateKey,
  };
}
