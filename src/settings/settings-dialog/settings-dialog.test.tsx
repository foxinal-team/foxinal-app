import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke } from "@tauri-apps/api/core";
import { SettingsDialog } from "./index";
import { DEFAULT_CONNECTION_PREFS } from "@/settings/connectionPrefs";
import { DEFAULT_TERMINAL_PREFS } from "@/settings/terminalPrefs";
import { DEFAULT_SECURITY_PREFS } from "@/security/prefs";

const baseProps = {
  open: true,
  appTheme: "dark",
  terminalPrefs: DEFAULT_TERMINAL_PREFS,
  connectionPrefs: DEFAULT_CONNECTION_PREFS,
  inventoryItems: [],
  securityEnabled: false,
  securityPrefs: DEFAULT_SECURITY_PREFS,
  onChangeTerminalPrefs: vi.fn(),
  onChangeConnectionPrefs: vi.fn(),
  onSecurityChange: vi.fn(),
  onVaultKeyChange: vi.fn(),
  onSecurityPrefsChange: vi.fn(),
  onClose: vi.fn(),
};

describe("SettingsDialog", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "list_ssh_known_hosts") return [];
      return undefined;
    });
  });

  it("does not show errors while typing the first scrollback character", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog {...baseProps} />);

    const scrollback = screen.getByLabelText("Scrollback lines");
    await user.clear(scrollback);
    await user.type(scrollback, "1");

    expect(scrollback).toHaveValue(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps an in-progress draft when prefs objects are cloned", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SettingsDialog {...baseProps} />);

    const scrollback = screen.getByLabelText("Scrollback lines");
    await user.clear(scrollback);
    await user.type(scrollback, "12000");

    rerender(
      <SettingsDialog
        {...baseProps}
        terminalPrefs={{ ...DEFAULT_TERMINAL_PREFS }}
        connectionPrefs={{ ...DEFAULT_CONNECTION_PREFS }}
      />,
    );

    expect(screen.getByLabelText("Scrollback lines")).toHaveValue(12000);
  });

  it("shows a scrollback error under the field on invalid save", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog {...baseProps} />);

    const scrollback = screen.getByLabelText("Scrollback lines");
    await user.clear(scrollback);
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(scrollback).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Scrollback must be a whole number from 0 to",
    );
    expect(baseProps.onChangeTerminalPrefs).not.toHaveBeenCalled();
  });

  it("does not show errors while typing the first master-password character", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog {...baseProps} />);

    await user.click(screen.getByRole("tab", { name: "Security" }));
    await user.type(screen.getByLabelText("Master password"), "a");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows master-password errors under the fields", async () => {
    const user = userEvent.setup();
    render(<SettingsDialog {...baseProps} />);

    await user.click(screen.getByRole("tab", { name: "Security" }));
    await user.click(screen.getByRole("button", { name: "Set master password" }));

    expect(screen.getByLabelText("Master password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByText("Confirm the new master password.")).toBeInTheDocument();
  });
});
