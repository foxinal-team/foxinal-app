import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoveToDialog } from "./index";
import type { InventoryItem } from "@/inventory/types";

const items: InventoryItem[] = [
  {
    id: "g1",
    kind: "group",
    name: "Backend",
    parentId: null,
    createdAt: 1,
  },
  {
    id: "g2",
    kind: "group",
    name: "Nested",
    parentId: "g1",
    createdAt: 2,
  },
  {
    id: "h1",
    kind: "host",
    name: "api",
    parentId: null,
    createdAt: 3,
    address: "10.0.0.1",
    port: 22,
    username: "root",
    authMethod: "password",
    password: "",
    privateKey: "",
  },
];

describe("MoveToDialog", () => {
  it("moves a host into a nested folder", async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render(
      <MoveToDialog
        open
        items={items}
        movingIds={["h1"]}
        onClose={vi.fn()}
        onMove={onMove}
      />,
    );

    expect(screen.getByText("Move “api”")).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Nested" }));
    await user.click(screen.getByRole("button", { name: "Move" }));

    expect(onMove).toHaveBeenCalledWith("g2");
  });

  it("disables moving a group into itself", () => {
    render(
      <MoveToDialog
        open
        items={items}
        movingIds={["g1"]}
        onClose={vi.fn()}
        onMove={vi.fn()}
      />,
    );

    expect(screen.getByRole("option", { name: "Backend" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Nested" })).toBeDisabled();
  });
});
