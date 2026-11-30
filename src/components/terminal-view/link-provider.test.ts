import { describe, expect, it } from "vitest";
import {
  findTerminalLinks,
  isLinkModifierPressed,
} from "./link-provider";

describe("terminal link provider", () => {
  it("detects HTTP/HTTPS URLs and trims trailing punctuation", () => {
    const links = findTerminalLinks(
      "Visit https://example.com/docs/v1?a=1&b=2, or (https://en.wikipedia.org/wiki/Foo_(bar)).",
    );

    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({
      kind: "url",
      target: "https://example.com/docs/v1?a=1&b=2",
    });
    expect(links[1]).toMatchObject({
      kind: "url",
      target: "https://en.wikipedia.org/wiki/Foo_(bar)",
    });
  });

  it("detects absolute POSIX paths and strips :line:col suffixes", () => {
    const links = findTerminalLinks(
      "error in /etc/nginx/nginx.conf:42:5 while reading /var/log/app.log",
    );

    expect(links).toHaveLength(2);
    expect(links[0]).toMatchObject({
      kind: "file",
      target: "/etc/nginx/nginx.conf",
      rawText: "/etc/nginx/nginx.conf:42:5",
      line: 42,
      column: 5,
    });
    expect(links[1]).toMatchObject({
      kind: "file",
      target: "/var/log/app.log",
    });
  });

  it("detects tilde and relative file paths", () => {
    const links = findTerminalLinks(
      "Edit ~/.ssh/config or ./docker-compose.yml or src/app/page.tsx:18",
    );

    expect(links).toHaveLength(3);
    expect(links[0]).toMatchObject({ kind: "file", target: "~/.ssh/config" });
    expect(links[1]).toMatchObject({ kind: "file", target: "./docker-compose.yml" });
    expect(links[2]).toMatchObject({
      kind: "file",
      target: "src/app/page.tsx",
      line: 18,
    });
  });

  it("avoids false positives for dates, ratios, bare slashes, and URL subpaths", () => {
    const links = findTerminalLinks(
      "Date 2026/12/01 ratio 1/2 root / and https://foxinal.dev/docs/guide",
    );

    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({
      kind: "url",
      target: "https://foxinal.dev/docs/guide",
    });
  });

  it("checks Cmd/Ctrl modifier state for link activation", () => {
    expect(isLinkModifierPressed({ metaKey: true, ctrlKey: false } as MouseEvent)).toBe(true);
    expect(isLinkModifierPressed({ metaKey: false, ctrlKey: true } as MouseEvent)).toBe(true);
    expect(isLinkModifierPressed({ metaKey: false, ctrlKey: false } as MouseEvent)).toBe(false);
  });
});
