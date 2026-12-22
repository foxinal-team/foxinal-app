import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FieldHelp } from "./index";

describe("FieldHelp", () => {
  it("opens a popover with the help content", async () => {
    const user = userEvent.setup();
    render(
      <FieldHelp label="About tunnel type" title="Tunnel type">
        <p>Local forwards a port on this Mac to a remote destination.</p>
      </FieldHelp>,
    );

    expect(screen.queryByText("Tunnel type")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "About tunnel type" }));

    expect(screen.getByText("Tunnel type")).toBeInTheDocument();
    expect(
      screen.getByText("Local forwards a port on this Mac to a remote destination."),
    ).toBeInTheDocument();
  });
});
