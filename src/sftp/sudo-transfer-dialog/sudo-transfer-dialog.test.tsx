import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SudoTransferDialog } from "./index";

const target = {
  entryName: "notes.txt",
  sourceLabel: "local",
  destLabel: "api",
  sourceIsRemote: false,
  destIsRemote: true,
  errorMessage: "Permission denied",
};

describe("SudoTransferDialog", () => {
  it("does not show errors while typing the first password character", async () => {
    const user = userEvent.setup();
    render(
      <SudoTransferDialog
        open
        target={target}
        onClose={vi.fn()}
        onRetry={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("Sudo password"), "x");
    expect(screen.getByLabelText("Sudo password")).toHaveValue("x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps a typed password when the parent re-renders with a cloned target", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(
      <SudoTransferDialog
        open
        target={target}
        onClose={vi.fn()}
        onRetry={onRetry}
      />,
    );

    await user.type(screen.getByLabelText("Sudo password"), "x");

    rerender(
      <SudoTransferDialog
        open
        target={{ ...target }}
        onClose={vi.fn()}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByLabelText("Sudo password")).toHaveValue("x");
  });

  it("shows a group error when neither sudo target is selected", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <SudoTransferDialog
        open
        target={target}
        onClose={vi.fn()}
        onRetry={onRetry}
      />,
    );

    await user.click(screen.getByLabelText("Destination (api)"));
    await user.click(screen.getByRole("button", { name: "Retry with sudo" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Select source or destination.",
    );
    expect(onRetry).not.toHaveBeenCalled();
  });
});
