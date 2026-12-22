import { describe, expect, it } from "vitest";
import { resolveHostForConnect } from "./connect";
import type { HostItem, Identity } from "./types";

const dest: HostItem = {
  id: "dest",
  kind: "host",
  name: "db",
  parentId: null,
  createdAt: 1,
  address: "10.0.0.8",
  port: 22,
  username: "app",
  authMethod: "password",
  password: "pw",
  privateKey: "",
  jumpHostId: "jump",
};

const jump: HostItem = {
  id: "jump",
  kind: "host",
  name: "bastion",
  parentId: null,
  createdAt: 1,
  address: "bastion.example",
  port: 22,
  username: "jump",
  authMethod: "key",
  password: "",
  privateKey: "KEY",
};

const identity: Identity = {
  id: "id-1",
  name: "deploy",
  username: "deploy",
  authMethod: "password",
  password: "secret",
  privateKey: "",
  createdAt: 1,
};

describe("resolveHostForConnect", () => {
  it("overlays identity credentials and resolves a jump host", () => {
    const result = resolveHostForConnect(
      { ...dest, identityId: "id-1" },
      [dest, jump],
      [identity],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.host.username).toBe("deploy");
    expect(result.value.host.password).toBe("secret");
    expect(result.value.jump?.id).toBe("jump");
  });

  it("fails when the jump host is missing", () => {
    const result = resolveHostForConnect(dest, [dest], []);
    expect(result.ok).toBe(false);
  });
});
