import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commitInventoryMove,
  moveDestinationLabel,
  movedItemsMessage,
  toastMovedWithUndo,
} from "./move-commit";
import type { InventoryItem } from "./types";
import type { MoveItemsResult } from "./useInventory";
import { toast } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    message: vi.fn(),
  },
}));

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

describe("move-commit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("labels root and group destinations", () => {
    expect(moveDestinationLabel(items, null)).toBe("All");
    expect(moveDestinationLabel(items, "g1")).toBe("Prod");
    expect(moveDestinationLabel(items, "missing")).toBe("group");
  });

  it("formats single and multi move messages", () => {
    expect(
      movedItemsMessage(items, [{ id: "h1", previousParentId: null }], "Prod"),
    ).toBe('Moved “api” into Prod.');
    expect(
      movedItemsMessage(
        items,
        [
          { id: "h1", previousParentId: null },
          { id: "g1", previousParentId: null },
        ],
        "All",
      ),
    ).toBe("Moved 2 items into All.");
  });

  it("commitInventoryMove toasts error when move fails", () => {
    const moveItems = vi.fn(
      (): MoveItemsResult => ({ ok: false, error: "Blocked." }),
    );
    expect(commitInventoryMove(items, ["h1"], "g1", moveItems)).toBe(false);
    expect(toast.error).toHaveBeenCalledWith("Blocked.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("commitInventoryMove toasts success with Undo action", () => {
    const moveItems = vi.fn(
      (): MoveItemsResult => ({
        ok: true,
        undos: [{ id: "h1", previousParentId: null }],
      }),
    );
    expect(commitInventoryMove(items, ["h1"], "g1", moveItems)).toBe(true);
    expect(toast.success).toHaveBeenCalledWith(
      'Moved “api” into Prod.',
      expect.objectContaining({
        action: expect.objectContaining({ label: "Undo" }),
      }),
    );
  });

  it("Undo action reverts each moved item", () => {
    const moveItems = vi.fn(
      (): MoveItemsResult => ({ ok: true, undos: [] }),
    );
    toastMovedWithUndo(
      "Moved.",
      [
        { id: "h1", previousParentId: null },
        { id: "g1", previousParentId: "x" },
      ],
      moveItems,
    );
    const call = vi.mocked(toast.success).mock.calls[0];
    const opts = call?.[1] as unknown as {
      action: { onClick: () => void };
    };
    opts.action.onClick();
    expect(moveItems).toHaveBeenCalledWith(["h1"], null);
    expect(moveItems).toHaveBeenCalledWith(["g1"], "x");
  });
});
