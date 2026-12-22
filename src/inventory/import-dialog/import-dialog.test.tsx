import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ImportDialog } from "./index";

describe("ImportDialog", () => {
  it("shows an under-field error when importing without a file", async () => {
    const user = userEvent.setup();
    const onImportJson = vi.fn();
    render(
      <ImportDialog
        open
        destinationLabel="Home"
        items={[]}
        onClose={vi.fn()}
        onImportJson={onImportJson}
        onImportSsh={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Import" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a foxinal export JSON file.",
    );
    expect(onImportJson).not.toHaveBeenCalled();
  });

  it("keeps the source switch usable without showing an error", async () => {
    const user = userEvent.setup();
    render(
      <ImportDialog
        open
        destinationLabel="Home"
        items={[]}
        onClose={vi.fn()}
        onImportJson={vi.fn()}
        onImportSsh={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "SSH config" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose an SSH config file.",
    );
  });
});
