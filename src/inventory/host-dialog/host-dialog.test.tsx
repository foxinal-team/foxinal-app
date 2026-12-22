import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HostDialog } from "./index";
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

describe("HostDialog", () => {
  it("does not show errors while typing the first character", async () => {
    const user = userEvent.setup();
    render(
      <HostDialog
        open
        mode="create"
        parentLabel="Home"
        onClose={vi.fn()}
        onSubmit={vi.fn().mockReturnValue({ ok: true })}
      />,
    );

    await user.type(screen.getByLabelText("Label"), "a");
    await user.type(screen.getByLabelText("Address"), "1");

    expect(screen.getByLabelText("Label")).toHaveValue("a");
    expect(screen.getByLabelText("Address")).toHaveValue("1");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps in-progress edits when the parent re-renders with a cloned host", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockReturnValue({ ok: true });
    const { rerender } = render(
      <HostDialog
        open
        mode="edit"
        parentLabel="Home"
        initialHost={host}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const address = screen.getByLabelText("Address");
    await user.clear(address);
    await user.type(address, "10.0.0.9");

    rerender(
      <HostDialog
        open
        mode="edit"
        parentLabel="Home"
        initialHost={{ ...host }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByLabelText("Address")).toHaveValue("10.0.0.9");
  });

  it("shows under-field errors for empty required fields", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <HostDialog
        open
        mode="create"
        parentLabel="Home"
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByText("Enter a hostname or IP address.")).toBeInTheDocument();
    expect(screen.getByText("Enter a username.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("clears a field error after the user types again", async () => {
    const user = userEvent.setup();
    render(
      <HostDialog
        open
        mode="create"
        parentLabel="Home"
        onClose={vi.fn()}
        onSubmit={vi.fn().mockReturnValue({ ok: true })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.type(screen.getByLabelText("Address"), "1");

    expect(
      screen.queryByText("Enter a hostname or IP address."),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Enter a username.")).toBeInTheDocument();
  });

  it("creates a host after valid input", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockReturnValue({ ok: true });
    render(
      <HostDialog
        open
        mode="create"
        parentLabel="Home"
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    await user.type(screen.getByLabelText("Address"), "10.0.0.8");
    await user.type(screen.getByLabelText("Username"), "ubuntu");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        address: "10.0.0.8",
        username: "ubuntu",
        port: 22,
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });
});
