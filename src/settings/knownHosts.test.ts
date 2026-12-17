import { describe, expect, it } from "vitest";
import type { InventoryItem } from "@/inventory/types";
import {
  filterKnownHosts,
  hostDisplayLabel,
  inventoryLabelForKnownHost,
  type KnownHostEntry,
} from "./knownHosts";

const sample: KnownHostEntry[] = [
  {
    id: "a",
    hosts: ["bastion.example.com"],
    hashed: false,
    port: null,
    keyType: "ssh-ed25519",
    fingerprint: "SHA256:abcdef1234567890",
  },
  {
    id: "b",
    hosts: ["db.internal"],
    hashed: false,
    port: 2222,
    keyType: "ssh-rsa",
    fingerprint: "SHA256:zzzz",
  },
  {
    id: "c",
    hosts: [],
    hashed: true,
    port: null,
    keyType: "ssh-ed25519",
    fingerprint: "SHA256:hashedkey",
  },
];

const inventory: InventoryItem[] = [
  {
    kind: "group",
    id: "g1",
    name: "Prod",
    parentId: null,
    createdAt: 1,
  },
  {
    kind: "host",
    id: "h1",
    name: "Bastion",
    parentId: "g1",
    createdAt: 2,
    address: "bastion.example.com",
    port: 22,
    username: "admin",
    authMethod: "password",
    password: "",
    privateKey: "",
  },
];

describe("knownHosts helpers", () => {
  it("filters by host, fingerprint, key type, and hashed keyword", () => {
    expect(filterKnownHosts(sample, "bastion")).toHaveLength(1);
    expect(filterKnownHosts(sample, "ssh-rsa")[0]?.id).toBe("b");
    expect(filterKnownHosts(sample, "SHA256:hashed")).toHaveLength(1);
    expect(filterKnownHosts(sample, "hashed")).toHaveLength(1);
    expect(filterKnownHosts(sample, "")).toHaveLength(3);
  });

  it("filters by inventory label via labelFor", () => {
    const filtered = filterKnownHosts(sample, "bastion", (entry) =>
      inventoryLabelForKnownHost(entry, inventory),
    );
    expect(filtered.map((e) => e.id)).toEqual(["a"]);
  });

  it("resolves inventory labels by address", () => {
    expect(inventoryLabelForKnownHost(sample[0]!, inventory)).toBe("Bastion");
    expect(inventoryLabelForKnownHost(sample[1]!, inventory)).toBeNull();
    expect(inventoryLabelForKnownHost(sample[2]!, inventory)).toBeNull();
  });

  it("formats display labels", () => {
    expect(hostDisplayLabel(sample[0]!)).toBe("bastion.example.com");
    expect(hostDisplayLabel(sample[1]!)).toBe("db.internal:2222");
    expect(hostDisplayLabel(sample[2]!)).toBe("Hashed host");
  });
});
