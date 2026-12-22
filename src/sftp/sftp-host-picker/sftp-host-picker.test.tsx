import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SftpHostPicker } from "./index";
import type { HostItem } from "@/inventory/types";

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

describe("SftpHostPicker", () => {
  it("keeps the first search character without showing an error", async () => {
    const user = userEvent.setup();
    render(
      <SftpHostPicker
        items={[host]}
        connecting={false}
        onSelectLocal={vi.fn()}
        onSelectHost={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const search = screen.getByPlaceholderText("Search groups and hosts…");
    await user.type(search, "a");

    expect(search).toHaveValue("a");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("api")).toBeInTheDocument();
  });

  it("selects a host after searching", async () => {
    const user = userEvent.setup();
    const onSelectHost = vi.fn();
    render(
      <SftpHostPicker
        items={[host]}
        connecting={false}
        onSelectLocal={vi.fn()}
        onSelectHost={onSelectHost}
        onClose={vi.fn()}
      />,
    );

    await user.type(screen.getByPlaceholderText("Search groups and hosts…"), "api");
    await user.click(screen.getByRole("button", { name: /api/i }));

    expect(onSelectHost).toHaveBeenCalledWith(host);
  });
});
