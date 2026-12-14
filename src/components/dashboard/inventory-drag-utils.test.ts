import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDragCursor,
  dropTargetFromPoint,
  edgeScrollInventory,
} from "./inventory-drag-utils";
import type { InventoryItem } from "@/inventory/types";

const items: InventoryItem[] = [
  {
    id: "g1",
    kind: "group",
    name: "Prod",
    parentId: null,
    createdAt: 1,
  },
  {
    id: "h1",
    kind: "host",
    name: "api",
    address: "10.0.0.1",
    port: 22,
    username: "root",
    authMethod: "password",
    password: "x",
    privateKey: "",
    parentId: null,
    createdAt: 2,
  },
];

describe("inventory-drag-utils", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete document.body.dataset.foxDropInvalid;
    document.body.style.cursor = "";
    document.body.innerHTML = "";
  });

  function mockElementsFromPoint(nodes: Element[]) {
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      writable: true,
      value: vi.fn(() => nodes),
    });
  }

  it("resolves crumb and group drop targets from the DOM", () => {
    const crumb = document.createElement("button");
    crumb.setAttribute("data-fox-drop", "root");
    crumb.setAttribute("data-fox-drop-kind", "crumb");
    document.body.appendChild(crumb);

    mockElementsFromPoint([crumb]);

    const rootTarget = dropTargetFromPoint(10, 10, ["h1"], items);
    expect(rootTarget).toEqual({
      kind: "crumb",
      id: null,
      valid: false,
      reason: "Already in that folder.",
    });

    const group = document.createElement("div");
    group.setAttribute("data-fox-drop", "g1");
    group.setAttribute("data-fox-drop-kind", "group");
    document.body.appendChild(group);
    mockElementsFromPoint([group]);

    const groupTarget = dropTargetFromPoint(10, 10, ["h1"], items);
    expect(groupTarget).toEqual({
      kind: "group",
      id: "g1",
      valid: true,
      reason: undefined,
    });
  });

  it("skips preview nodes and self drop targets", () => {
    const preview = document.createElement("div");
    preview.setAttribute("data-fox-drag-preview", "");
    const self = document.createElement("div");
    self.setAttribute("data-fox-drop", "h1");
    document.body.append(preview, self);
    mockElementsFromPoint([preview, self]);

    expect(dropTargetFromPoint(1, 1, ["h1"], items)).toBeNull();
  });

  it("edge-scrolls when pointer is near list edges", () => {
    const scroller = document.createElement("div");
    scroller.setAttribute("data-fox-inventory-scroll", "");
    scroller.scrollTop = 40;
    document.body.appendChild(scroller);
    vi.spyOn(scroller, "getBoundingClientRect").mockReturnValue({
      top: 100,
      bottom: 400,
      left: 0,
      right: 100,
      width: 100,
      height: 300,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });

    edgeScrollInventory(110);
    expect(scroller.scrollTop).toBeLessThan(40);

    scroller.scrollTop = 40;
    edgeScrollInventory(390);
    expect(scroller.scrollTop).toBeGreaterThan(40);
  });

  it("toggles invalid drag cursor on the body", () => {
    applyDragCursor(true);
    expect(document.body.dataset.foxDropInvalid).toBe("true");
    expect(document.body.style.cursor).toBe("not-allowed");
    applyDragCursor(false);
    expect(document.body.dataset.foxDropInvalid).toBeUndefined();
    expect(document.body.style.cursor).toBe("grabbing");
  });
});
