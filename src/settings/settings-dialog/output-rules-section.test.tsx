import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OutputRulesSection } from "./output-rules-section";

describe("OutputRulesSection", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not show errors while typing the first character", async () => {
    const user = userEvent.setup();
    render(<OutputRulesSection />);

    await user.click(screen.getByRole("button", { name: "Add rule" }));
    await user.type(screen.getByLabelText("Name"), "D");

    expect(screen.getByLabelText("Name")).toHaveValue("D");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows under-field errors when saving an empty rule", async () => {
    const user = userEvent.setup();
    render(<OutputRulesSection />);

    await user.click(screen.getByRole("button", { name: "Add rule" }));
    await user.click(screen.getByRole("button", { name: "Save rule" }));

    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Pattern")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
  });
});
