import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IdentityDialog } from "./index";
import type { Identity } from "@/inventory/types";

const existing: Identity = {
  id: "id-1",
  name: "prod deploy",
  username: "deploy",
  authMethod: "password",
  password: "secret",
  privateKey: "",
  createdAt: 1,
};

describe("IdentityDialog", () => {
  it("does not show errors while typing the first character", async () => {
    const user = userEvent.setup();
    render(
      <IdentityDialog
        open
        onClose={vi.fn()}
        onSubmit={vi.fn().mockReturnValue({ ok: true })}
      />,
    );

    await user.type(screen.getByLabelText("Name"), "p");

    expect(screen.getByLabelText("Name")).toHaveValue("p");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps in-progress edits when the parent re-renders with a cloned identity", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockReturnValue({ ok: true });
    const { rerender } = render(
      <IdentityDialog
        open
        identity={existing}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "staging");

    rerender(
      <IdentityDialog
        open
        identity={{ ...existing }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByLabelText("Name")).toHaveValue("staging");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows field errors under empty required fields on submit", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<IdentityDialog open onClose={vi.fn()} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Enter a name.")).toBeInTheDocument();
    expect(screen.getByText("Enter a username.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("clears a field error after the user types again", async () => {
    const user = userEvent.setup();
    render(
      <IdentityDialog
        open
        onClose={vi.fn()}
        onSubmit={vi.fn().mockReturnValue({ ok: true })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.type(screen.getByLabelText("Name"), "p");

    expect(screen.queryByText("Enter a name.")).not.toBeInTheDocument();
    expect(screen.getByText("Enter a username.")).toBeInTheDocument();
  });

  it("requires a private key for SSH key identities", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<IdentityDialog open onClose={vi.fn()} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Name"), "prod");
    await user.type(screen.getByLabelText("Username"), "deploy");
    await user.click(screen.getByRole("button", { name: "SSH key" }));
    await user.type(screen.getByLabelText("Private key"), "x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Password" }));
    await user.type(screen.getByLabelText("Password"), "x");
    await user.click(screen.getByRole("button", { name: "SSH key" }));

    await user.clear(screen.getByLabelText("Private key"));
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(
      screen.getByText("Paste a private key, or switch to password auth."),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("maps a duplicate-name save error onto the name field", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockReturnValue({
      ok: false,
      error: "An identity with this name already exists.",
    });
    render(<IdentityDialog open onClose={vi.fn()} onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Name"), "prod");
    await user.type(screen.getByLabelText("Username"), "deploy");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(
      screen.getByText("An identity with this name already exists."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
  });

  it("submits an SSH key identity", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockReturnValue({ ok: true });
    render(
      <IdentityDialog open onClose={onClose} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByLabelText("Name"), "prod");
    await user.type(screen.getByLabelText("Username"), "deploy");
    await user.click(screen.getByRole("button", { name: "SSH key" }));
    await user.type(screen.getByLabelText("Private key"), "dummy-key");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        authMethod: "key",
        privateKey: "dummy-key",
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the dialog open when save fails for a reason other than the name", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockReturnValue({
      ok: false,
      error: "Could not save identity.",
    });
    render(
      <IdentityDialog open onClose={onClose} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByLabelText("Name"), "prod");
    await user.type(screen.getByLabelText("Username"), "deploy");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("submits a password identity and closes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmit = vi.fn().mockReturnValue({ ok: true });
    render(
      <IdentityDialog open onClose={onClose} onSubmit={onSubmit} />,
    );

    await user.type(screen.getByLabelText("Name"), "prod");
    await user.type(screen.getByLabelText("Username"), "deploy");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "prod",
        username: "deploy",
        authMethod: "password",
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });
});
