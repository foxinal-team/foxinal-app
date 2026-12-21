import { describe, expect, it } from "vitest";
import {
  applyOptions,
  concreteHostAliases,
  emptyOptionMap,
  isEncryptedPrivateKey,
  isWildcardPattern,
  parseSshConfig,
} from "./ssh-config";

describe("parseSshConfig", () => {
  it("parses Host aliases, quoted values, and equals syntax", () => {
    const parsed = parseSshConfig(`
# comment
Host api-01
  HostName=api.prod.internal
  User "deploy bot"
  Port 2222
  IdentityFile ~/.ssh/id_ed25519
`);

    const host = parsed.blocks.find((block) => block.kind === "host");
    expect(host).toMatchObject({
      kind: "host",
      patterns: ["api-01"],
    });
    if (!host || host.kind !== "host") throw new Error("expected host");
    expect(applyOptions(emptyOptionMap(), host.options)).toEqual({
      hostname: "api.prod.internal",
      user: "deploy bot",
      port: 2222,
      identityFiles: ["~/.ssh/id_ed25519"],
    });
  });

  it("keeps Host * defaults and skips Match options", () => {
    const parsed = parseSshConfig(`
Host *
  User ops
  Port 2200

Match host secret
  User hidden

Host db
  HostName 10.0.0.8
`);

    const defaults = parsed.blocks.find((block) => block.kind === "host");
    expect(defaults && defaults.kind === "host" ? defaults.patterns : []).toEqual([
      "*",
    ]);
    expect(parsed.blocks.some((block) => block.kind === "match")).toBe(true);
    const db = parsed.blocks.filter((block) => block.kind === "host")[1];
    if (!db || db.kind !== "host") throw new Error("expected db host");
    expect(concreteHostAliases(db.patterns)).toEqual(["db"]);
  });

  it("collects Include paths on the current block", () => {
    const parsed = parseSshConfig(`
Include ~/.ssh/config.d/*
Host jump
  Include extra.conf
  HostName bastion.example
`);
    expect(parsed.blocks[0]).toMatchObject({
      kind: "defaults",
      includes: ["~/.ssh/config.d/*"],
    });
    const jump = parsed.blocks.find(
      (block) => block.kind === "host" && block.patterns.includes("jump"),
    );
    expect(jump && jump.kind === "host" ? jump.includes : []).toEqual([
      "extra.conf",
    ]);
  });
});

describe("host patterns", () => {
  it("treats wildcards and negations as non-importable aliases", () => {
    expect(isWildcardPattern("*")).toBe(true);
    expect(isWildcardPattern("prod-*")).toBe(true);
    expect(isWildcardPattern("!skip")).toBe(true);
    expect(concreteHostAliases(["web", "prod-*", "!old"])).toEqual(["web"]);
  });
});

describe("private keys", () => {
  it("detects encrypted PEM keys", () => {
    expect(
      isEncryptedPrivateKey(`-----BEGIN RSA PRIVATE KEY-----
Proc-Type: 4,ENCRYPTED
DEK-Info: AES-128-CBC,abc

xxxx
-----END RSA PRIVATE KEY-----`),
    ).toBe(true);
  });
});
