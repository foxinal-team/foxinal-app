import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dashboard } from "@/components/dashboard";
import { DEFAULT_SECURITY_PREFS } from "@/security/prefs";
import type { HostItem } from "@/inventory/types";

vi.mock("@/components/terminal-view", () => ({
  TerminalView: ({ sessionId }: { sessionId: string }) => (
    <div data-testid={`pane-${sessionId}`}>Terminal Mock: {sessionId}</div>
  ),
}));

const defaultProps = {
  vaultKey: null,
  initialItems: [] as HostItem[],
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

describe("Connections and tunnel flows", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("lets the user type the first character of a new group without an error", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} />);

    await user.click(screen.getAllByRole("button", { name: "New group" })[0]);
    await user.type(screen.getByLabelText("Name"), "B");

    expect(screen.getByLabelText("Name")).toHaveValue("B");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a group from the Connections page", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} />);

    await user.click(screen.getAllByRole("button", { name: "New group" })[0]);
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Enter a group name.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Name"), "Backend");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByText("Backend")).toBeInTheDocument();
  });

  it("lets the user type the first character of a new host without an error", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} />);

    await user.click(screen.getAllByRole("button", { name: "New host" })[0]);
    await user.type(screen.getByLabelText("Address"), "1");

    expect(screen.getByLabelText("Address")).toHaveValue("1");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a host from the Connections page", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} />);

    await user.click(screen.getAllByRole("button", { name: "New host" })[0]);
    await user.click(screen.getByRole("button", { name: "Create" }));
    expect(screen.getByText("Enter a hostname or IP address.")).toBeInTheDocument();
    expect(screen.getByText("Enter a username.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Address"), "10.0.0.8");
    await user.type(screen.getByLabelText("Username"), "ubuntu");
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByText("10.0.0.8")).toBeInTheDocument();
  });

  it("lets the user type the first character of a new tunnel without an error", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} initialItems={[host]} />);

    await user.click(screen.getByRole("button", { name: "Tunnels" }));
    await user.click(screen.getByRole("button", { name: "New tunnel" }));

    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "p");

    expect(name).toHaveValue("p");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("creates a tunnel from the Tunnels page", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} initialItems={[host]} />);

    await user.click(screen.getByRole("button", { name: "Tunnels" }));
    await user.click(screen.getByRole("button", { name: "New tunnel" }));
    await user.click(screen.getByRole("button", { name: "Create" }));

    expect(screen.getByText("Local forward")).toBeInTheDocument();
  });

  it("lets the user type the first command-palette character without an error", async () => {
    const user = userEvent.setup();
    render(<Dashboard {...defaultProps} />);

    await user.click(screen.getByRole("button", { name: "Command Palette" }));
    await user.type(
      screen.getByPlaceholderText("Type a command, host name, or search…"),
      "k",
    );

    expect(
      screen.getByPlaceholderText("Type a command, host name, or search…"),
    ).toHaveValue("k");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
