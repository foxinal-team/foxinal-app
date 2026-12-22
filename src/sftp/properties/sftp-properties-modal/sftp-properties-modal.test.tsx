import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke } from "@tauri-apps/api/core";
import { SftpPropertiesModal } from "./index";
import type { FilePermissionsInfo, FsEntry } from "@/sftp/types";

const entry: FsEntry = {
  name: "notes.txt",
  path: "/tmp/notes.txt",
  kind: "file",
  size: 12,
  modified: null,
  hidden: false,
};

const info: FilePermissionsInfo = {
  path: entry.path,
  name: entry.name,
  isDir: false,
  isSymlink: false,
  size: 12,
  sizeLabel: "12 B",
  modified: null,
  modifiedLabel: "—",
  accessed: null,
  accessedLabel: "—",
  mode: 0o644,
  modeOctal: "0644",
  modeSymbolic: "-rw-r--r--",
  readOnly: false,
};

describe("SftpPropertiesModal", () => {
  beforeEach(() => {
    vi.mocked(invoke).mockImplementation(async (cmd: string) => {
      if (cmd === "fs_get_properties") return info;
      return undefined;
    });
  });

  it("does not show errors while typing the first octal character", async () => {
    const user = userEvent.setup();
    render(
      <SftpPropertiesModal
        open
        entry={entry}
        connection={{ kind: "local" }}
        onClose={vi.fn()}
      />,
    );

    const octal = await screen.findByLabelText("Octal");
    await user.clear(octal);
    await user.type(octal, "7");

    expect(octal).toHaveValue("7");
    expect(screen.queryByText(/valid 3 or 4-digit octal/i)).not.toBeInTheDocument();
  });

  it("shows an octal error under the field on invalid apply", async () => {
    const user = userEvent.setup();
    render(
      <SftpPropertiesModal
        open
        entry={entry}
        connection={{ kind: "local" }}
        onClose={vi.fn()}
      />,
    );

    const octal = await screen.findByLabelText("Octal");
    await user.clear(octal);
    await user.type(octal, "9");
    await user.click(screen.getByRole("button", { name: "Apply Changes" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Enter a valid 3 or 4-digit octal permission (e.g. 0755 or 644).",
        ),
      ).toBeInTheDocument();
    });
    expect(octal).toHaveAttribute("aria-invalid", "true");
  });
});
