import { beforeEach, describe, expect, it } from "vitest";
import {
  buildLastSessionSnapshot,
  findHostById,
  LAST_SESSION_KEY,
  loadLastSession,
  restoreSessionTabs,
  saveLastSession,
} from "./last-session";
import { createLeaf, type SessionTab } from "./sessions";
import type { HostItem, InventoryItem } from "@/inventory/types";

const host: HostItem = {
  id: "h1",
  kind: "host",
  name: "api",
  parentId: null,
  createdAt: 1,
  address: "10.0.0.1",
  port: 22,
  username: "root",
  authMethod: "password",
  password: "",
  privateKey: "",
};

function localTab(): SessionTab {
  const layout = createLeaf({ kind: "local" });
  return {
    id: "tab-1",
    title: "Local",
    subtitle: "Your OS shell",
    session: { kind: "local" },
    layout,
    activePaneId: layout.id,
  };
}

describe("last session", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("round-trips a local tab snapshot", () => {
    const snapshot = buildLastSessionSnapshot({
      view: "session",
      activeTabId: "tab-1",
      tabs: [localTab()],
      sftpLeftHostId: null,
      sftpRightHostId: null,
    });
    saveLastSession(snapshot);

    expect(loadLastSession()).toEqual(snapshot);

    const restored = restoreSessionTabs(snapshot, [], []);
    expect(restored.tabs).toHaveLength(1);
    expect(restored.tabs[0].session).toEqual({ kind: "local" });
    expect(restored.activeTabId).toBe("tab-1");
  });

  it("drops SSH tabs whose host is gone and ignores corrupt storage", () => {
    localStorage.setItem(LAST_SESSION_KEY, "{");
    expect(loadLastSession()).toBeNull();

    const restored = restoreSessionTabs(
      {
        version: 1,
        view: "session",
        activeTabId: "tab-ssh",
        tabs: [
          {
            id: "tab-ssh",
            title: "api",
            subtitle: "root@10.0.0.1",
            activePaneId: "pane-1",
            session: { kind: "ssh", hostId: "missing" },
            layout: {
              type: "leaf",
              id: "pane-1",
              session: { kind: "ssh", hostId: "missing" },
              title: "api",
              subtitle: "root@10.0.0.1",
            },
          },
        ],
        sftpLeftHostId: "h1",
        sftpRightHostId: null,
      },
      [host] satisfies InventoryItem[],
      [],
    );

    expect(restored.tabs).toHaveLength(0);
    expect(findHostById([host], "h1")?.name).toBe("api");
    expect(findHostById([host], null)).toBeNull();
  });
});
