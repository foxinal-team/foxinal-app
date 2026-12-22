import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/security/masterPassword", async () => {
  const actual = await vi.importActual<typeof import("@/security/masterPassword")>(
    "@/security/masterPassword",
  );
  return {
    ...actual,
    hasMasterPassword: () => true,
  };
});

vi.mock("@/components/terminal-view", () => ({
  TerminalView: ({ sessionId }: { sessionId: string }) => (
    <div data-testid={`pane-${sessionId}`}>Terminal Mock: {sessionId}</div>
  ),
}));

vi.mock("@/components/dashboard", () => ({
  Dashboard: () => <div>Dashboard mock</div>,
}));

import { FoxinalApp } from "./index";

describe("Unlock form", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("does not show an error while typing the first password character", async () => {
    const user = userEvent.setup();
    render(<FoxinalApp />);

    await user.type(screen.getByLabelText("Master password"), "a");

    expect(screen.getByLabelText("Master password")).toHaveValue("a");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the empty password error under the field", async () => {
    const user = userEvent.setup();
    render(<FoxinalApp />);

    await user.click(screen.getByRole("button", { name: "Unlock" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter your master password.",
    );
    expect(screen.getByLabelText("Master password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });
});
