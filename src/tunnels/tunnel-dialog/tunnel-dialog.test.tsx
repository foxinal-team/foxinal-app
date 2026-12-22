import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TunnelDialog } from "./index";
import type { HostItem } from "@/inventory/types";
import type { SavedTunnel } from "@/tunnels/store";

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

const tunnel: SavedTunnel = {
  id: "t1",
  name: "Local forward",
  hostId: "h1",
  kind: "local",
  bindHost: "127.0.0.1",
  bindPort: 8080,
  destHost: "127.0.0.1",
  destPort: 80,
};

describe("TunnelDialog", () => {
  it("does not show errors while typing the first character", async () => {
    const user = userEvent.setup();
    render(
      <TunnelDialog
        open
        hosts={[host]}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "p");

    expect(name).toHaveValue("p");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps in-progress edits when the parent re-renders with a cloned tunnel", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const { rerender } = render(
      <TunnelDialog
        open
        tunnel={tunnel}
        hosts={[host]}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "db");

    rerender(
      <TunnelDialog
        open
        tunnel={{ ...tunnel }}
        hosts={[host]}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByLabelText("Name")).toHaveValue("db");
  });

  it("shows under-field errors when required values are cleared", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <TunnelDialog
        open
        hosts={[host]}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.clear(screen.getByLabelText("Name"));
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByText("Enter a tunnel name.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("explains tunnel types in the Type field help popover", async () => {
    const user = userEvent.setup();
    render(
      <TunnelDialog
        open
        hosts={[host]}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "About Type" }));
    const help = screen.getByText("Tunnel type").parentElement;
    expect(help).toHaveTextContent("Local (-L)");
    expect(help).toHaveTextContent("apps on this Mac");
    expect(help).toHaveTextContent("Dynamic SOCKS (-D)");
  });

  it("creates a tunnel with the default host", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn();
    render(
      <TunnelDialog
        open
        hosts={[host]}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Local forward",
        hostId: "h1",
        kind: "local",
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });
});
