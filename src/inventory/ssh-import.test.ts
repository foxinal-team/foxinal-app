import { describe, expect, it } from "vitest";
import {
  buildSshImportItems,
  defaultSshConfigPath,
  expandSshPath,
  previewSshConfigImport,
  type SshImportIo,
} from "./ssh-import";
import type { HostItem, InventoryItem } from "./types";

const HOME = "/Users/dev";

function ioFor(files: Record<string, string>): SshImportIo {
  return {
    homeDir: HOME,
    username: "danial",
    readFile: async (path) => {
      const hit = files[path];
      if (hit === undefined) throw new Error(`missing ${path}`);
      return hit;
    },
  };
}

const existingHost: HostItem = {
  id: "h1",
  kind: "host",
  name: "api-01",
  parentId: null,
  createdAt: 1,
  address: "api.prod.internal",
  port: 22,
  username: "deploy",
  authMethod: "password",
  password: "",
  privateKey: "",
};

describe("expandSshPath", () => {
  it("expands home and relative paths", () => {
    expect(defaultSshConfigPath(HOME)).toBe("/Users/dev/.ssh/config");
    expect(expandSshPath("~/.ssh/id_ed25519", HOME, "/Users/dev/.ssh")).toBe(
      "/Users/dev/.ssh/id_ed25519",
    );
    expect(expandSshPath("extra.conf", HOME, "/Users/dev/.ssh")).toBe(
      "/Users/dev/.ssh/extra.conf",
    );
  });
});

describe("previewSshConfigImport", () => {
  it("imports concrete hosts, applies Host * defaults, and loads keys", async () => {
    const preview = await previewSshConfigImport(
      "/Users/dev/.ssh/config",
      [],
      ioFor({
        "/Users/dev/.ssh/config": `
Host *
  User ops
  IdentityFile ~/.ssh/id_ed25519

Host api-01
  HostName api.prod.internal

Host prod-*
  HostName 10.0.0.9
`,
        "/Users/dev/.ssh/id_ed25519":
          "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU=\n-----END OPENSSH PRIVATE KEY-----",
      }),
    );

    expect(preview.candidates).toHaveLength(1);
    expect(preview.candidates[0]).toMatchObject({
      name: "api-01",
      address: "api.prod.internal",
      username: "ops",
      port: 22,
      authMethod: "key",
      keyStatus: "loaded",
    });
  });

  it("follows Include files and flags duplicates", async () => {
    const items: InventoryItem[] = [existingHost];
    const preview = await previewSshConfigImport(
      "/Users/dev/.ssh/config",
      items,
      ioFor({
        "/Users/dev/.ssh/config": `
Include extra.conf
Host db
  HostName 10.0.0.8
  User postgres
`,
        "/Users/dev/.ssh/extra.conf": `
Host api-01
  HostName api.prod.internal
  User deploy
`,
      }),
    );

    const names = preview.candidates.map((candidate) => candidate.name);
    expect(names).toEqual(["api-01", "db"]);
    expect(preview.candidates.find((c) => c.name === "api-01")?.duplicate).toBe(
      true,
    );
    expect(preview.candidates.find((c) => c.name === "db")?.username).toBe(
      "postgres",
    );
  });

  it("falls back to the local username and warns on ProxyJump", async () => {
    const preview = await previewSshConfigImport(
      "/Users/dev/.ssh/config",
      [],
      ioFor({
        "/Users/dev/.ssh/config": `
Host bastion
  HostName jump.example
  ProxyJump bastion
`,
      }),
    );
    expect(preview.candidates[0]?.username).toBe("danial");
    expect(preview.candidates[0]?.warnings.join(" ")).toMatch(/ProxyJump/);
  });
});

describe("buildSshImportItems", () => {
  it("wraps selected hosts in an SSH config group and drops duplicates", () => {
    const items = buildSshImportItems(
      [
        {
          id: "api-01",
          name: "api-01",
          address: "api.prod.internal",
          port: 22,
          username: "deploy",
          authMethod: "password",
          privateKey: "",
          keyStatus: "none",
          warnings: [],
          duplicate: true,
        },
        {
          id: "db",
          name: "db",
          address: "10.0.0.8",
          port: 22,
          username: "postgres",
          authMethod: "password",
          privateKey: "",
          keyStatus: "none",
          warnings: [],
          duplicate: false,
        },
      ],
    );

    expect(items[0]).toMatchObject({ kind: "group", name: "SSH config" });
    expect(items.filter((item) => item.kind === "host")).toHaveLength(1);
    expect(items[1]).toMatchObject({ name: "db", parentId: items[0].id });
  });
});
