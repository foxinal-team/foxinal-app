import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dashboard } from "@/components/dashboard";
import { DEFAULT_SECURITY_PREFS } from "@/security/prefs";

vi.mock("@/components/terminal-view", () => ({
  TerminalView: ({ sessionId }: { sessionId: string }) => (
    <div data-testid={`pane-${sessionId}`}>Terminal Mock: {sessionId}</div>
  ),
}));

const defaultProps = {
  vaultKey: null,
  initialItems: [],
  securityEnabled: false,
  securityPrefs: DEFAULT_SECURITY_PREFS,
  onLock: vi.fn(),
  onSecurityChange: vi.fn(),
  onVaultKeyChange: vi.fn(),
  onSecurityPrefsChange: vi.fn(),
  theme: "dark",
  themeLabel: "Dark",
  onCycleTheme: vi.fn(),
};

describe("Keys page identity flow", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("lets the user type the first character of a new identity without an error", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} />);

    await user.click(screen.getByRole("button", { name: "Keys" }));
    await user.click(screen.getByRole("button", { name: "New identity" }));
    await user.type(screen.getByLabelText("Name"), "p");

    expect(screen.getByLabelText("Name")).toHaveValue("p");
    expect(screen.queryByText("Enter a name.")).not.toBeInTheDocument();
  });

  it("creates an identity and lists it on the Keys page", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} />);

    await user.click(screen.getByRole("button", { name: "Keys" }));
    await user.click(screen.getByRole("button", { name: "New identity" }));
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Enter a name.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Name"), "prod");
    await user.type(screen.getByLabelText("Username"), "deploy");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByText("prod")).toBeInTheDocument();
    expect(screen.getByText(/deploy · Password/)).toBeInTheDocument();
  });

  it("edits and deletes an identity from the Keys page", async () => {
    const user = userEvent.setup();
    render(
      <Dashboard
        {...defaultProps}
        initialIdentities={[
          {
            id: "id-1",
            name: "prod",
            username: "deploy",
            authMethod: "password",
            password: "",
            privateKey: "",
            createdAt: 1,
          },
        ]}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Keys" }));
    await user.click(screen.getByRole("button", { name: /prod deploy/i }));
    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "staging");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("staging")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete staging" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.queryByText("staging")).not.toBeInTheDocument();
  });
});
