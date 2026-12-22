import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke } from "@tauri-apps/api/core";
import { KnownHostsSection } from "./known-hosts-section";

describe("KnownHostsSection", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "list_ssh_known_hosts") {
        return [
          {
            id: "kh-1",
            hosts: ["api.example.com"],
            hashed: false,
            port: 22,
            keyType: "ssh-ed25519",
            fingerprint: "SHA256:abcdef",
          },
        ];
      }
      return undefined;
    });
  });

  it("keeps the first search character without showing an error", async () => {
    const user = userEvent.setup();
    render(<KnownHostsSection active inventoryItems={[]} />);

    const search = await screen.findByLabelText("Search trusted hosts");
    await user.type(search, "a");

    expect(search).toHaveValue("a");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
