import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FindReplaceWidget } from "./index";

describe("FindReplaceWidget", () => {
  it("keeps the first find character without showing an error", async () => {
    const user = userEvent.setup();
    render(
      <FindReplaceWidget view={null} isOpen onClose={vi.fn()} />,
    );

    const find = screen.getByPlaceholderText("Find");
    await user.type(find, "a");

    expect(find).toHaveValue("a");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
