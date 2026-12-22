import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NameDialog } from "./index";

describe("NameDialog", () => {
  it("does not show errors while typing the first character", async () => {
    const user = userEvent.setup();
    render(
      <NameDialog
        open
        title="New Group"
        lede="Create a folder"
        submitLabel="Create"
        onClose={vi.fn()}
        onSubmitName={vi.fn().mockReturnValue({ ok: true })}
      />,
    );

    await user.type(screen.getByLabelText("Name"), "P");

    expect(screen.getByLabelText("Name")).toHaveValue("P");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the empty-name error under the field", async () => {
    const user = userEvent.setup();
    const onSubmitName = vi.fn();
    render(
      <NameDialog
        open
        title="New Group"
        lede="Create a folder"
        submitLabel="Create"
        onClose={vi.fn()}
        onSubmitName={onSubmitName}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Enter a name.");
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(onSubmitName).not.toHaveBeenCalled();
  });

  it("clears the error after typing and submits a valid name", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmitName = vi.fn().mockReturnValue({ ok: true });
    render(
      <NameDialog
        open
        title="New Group"
        lede="Create a folder"
        submitLabel="Create"
        onClose={onClose}
        onSubmitName={onSubmitName}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Create" }));
    await user.type(screen.getByLabelText("Name"), "Prod");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(onSubmitName).toHaveBeenCalledWith("Prod");
    expect(onClose).toHaveBeenCalled();
  });

  it("shows a save error under the field", async () => {
    const user = userEvent.setup();
    render(
      <NameDialog
        open
        title="New Group"
        lede="Create a folder"
        submitLabel="Create"
        onClose={vi.fn()}
        onSubmitName={vi.fn().mockReturnValue({
          ok: false,
          error: "A group with this name already exists.",
        })}
      />,
    );

    await user.type(screen.getByLabelText("Name"), "Prod");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "A group with this name already exists.",
    );
  });
});
