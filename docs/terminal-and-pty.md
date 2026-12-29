# Terminal & PTY Subsystem

Foxinal integrates terminal emulation with native OS pseudo-terminals (PTY) to run local shells and remote SSH connections seamlessly.

---

## Technical Stack

- **Frontend Terminal**: [`@xterm/xterm`](https://github.com/xtermjs/xterm.js) with `@xterm/addon-fit` for dynamic responsive resizing.
- **Backend PTY**: Embedded Rust plugin crate `crates/tauri-plugin-pty` using platform-native PTY bindings (`portable-pty` / `pty-process`).
- **Communication Protocol**: Bidirectional data streaming over Tauri events and IPC commands.

---

## Session Types

### 1. Local Shell Sessions
- Discovers the default system shell via the `default_shell` Tauri command:
  - macOS: `/bin/zsh` (or `$SHELL`)
  - Linux: `/bin/bash` (or `$SHELL`)
  - Windows: `powershell.exe`
- Spawns the native shell directly in a PTY with clean environment variables.

### 2. Remote SSH Sessions
When a host connection is initiated:
1. **Prepare Launch (`prepare_ssh_launch`)**:
   - Rust verifies host, port, and username.
   - Generates isolated SSH arguments:
     - `StrictHostKeyChecking=accept-new`
     - `UserKnownHostsFile=<app_data_dir>/ssh_known_hosts`
     - `GlobalKnownHostsFile=/dev/null` (or `NUL` on Windows)
     - Keep-alive from Settings → Terminal (`foxinal-connection-prefs`): `ServerAliveInterval` (default 30, `0` disables), `ServerAliveCountMax` (default 3), `TCPKeepAlive` (default on)
     - **Auto-reconnect** (default on): after a ready SSH session exits, retries with exponential backoff up to max attempts; overlay shows attempt progress + Cancel; auth/host-key failures do not auto-retry
     - `-tt` to enforce pseudo-terminal allocation.
     - Optional jump host via `ProxyCommand` (`ssh -W`) using the bastion’s own auth. Password prompts inject the jump password first, then the destination password.
2. **Authentication Handling**:
   - **Key-based Auth**: Private key is written to a temporary file with restricted permissions (`0600` on Unix), passed via `-i <path>`, and deleted once launched using `cleanup_ssh_temp`.
   - **Password Auth**: Native password prompts detected by `TerminalView.tsx` automatically inject stored credentials or prompt the user.
3. **Host Key Changes**:
   - If a host key changes, Foxinal provides in-app recovery via `clear_ssh_host_key` to remove outdated signatures from `ssh_known_hosts`.
4. **Known Hosts Manager** (Settings → Security → Trusted hosts):
   - `list_ssh_known_hosts` — parse app-data `ssh_known_hosts` into entries (hosts, key type, SHA256 fingerprint; hashed markers shown as “Hashed host”).
   - `remove_ssh_known_host` — delete one entry by stable id (rewrite file).
   - `clear_all_ssh_known_hosts` — empty the file.
   - Connection overlay still uses `clear_ssh_host_key(address, port)` (pattern match + `ssh-keygen -R` for hashed lines).

---

## Terminal Configuration & Preferences

Terminal styling and behavior is configured in [`src/settings/terminalPrefs.ts`](file:///Users/danial/Documents/Projects/foxinal/src/settings/terminalPrefs.ts):
- **Themes**: Built-in dark/light palettes, customized foreground/background, cursor color, and ANSI 16-color palette.
- **Typography**: Custom font families (e.g. `Space Grotesk`, JetBrains Mono, Fira Code), font size, line height, font weight.
- **Behavior**: Cursor style (block, underline, bar), cursor blinking, scrollback buffer length, copy-on-select, and paste formatting.

---

## Split Panes & Recursive Nested Tiling

Each session tab supports arbitrary, recursive binary tree pane splitting:
- **Binary Split Tree Architecture**: Panes are structured in a binary tree (`TerminalLayoutNode` with `leaf` and `split` nodes).
- **Targeted Splitting**: Splitting vertically or horizontally splits **only the active pane** clicked, leaving all sibling and parent splits intact.
- **Independent PTY Lifecycle**: Each pane maintains its own stable `paneId`, PTY spawn process, and output buffer.
- **Draggable Resizers per Branch**: Smooth divider drag handles allow dynamic resizing of ratios (20%–80%) on each specific branch independently.
- **Automatic 50% Reset**: When panes are closed and a branch collapses or resets, newly created splits always default to a clean 50/50 balance.
- **Maximized Mode with Paging**: Any pane in a complex tiling layout can be maximized to 100% full screen with prev/next chevron navigation to cycle through all other panes in the tab.
- **Active Focus Ring**: Active pane is outlined with Foxinal accent styling (`ring-fox/60`) and receives keyboard focus.

---

## Buffer Search (`Cmd/Ctrl + F`)

Powered by `@xterm/addon-search`:
- **Keyboard Trigger**: Press `Cmd + F` (macOS) or `Ctrl + F` (Linux/Windows) inside any terminal pane.
- **Controls**:
  - `Enter` / `Shift + Enter`: Jump to next / previous match.
  - `Aa`: Toggle case-sensitivity.
  - `\b`: Toggle whole-word matching.
  - `.*`: Toggle regular expression mode.
  - `Esc`: Close search and return focus to the active terminal.

---

## Detach / Pop-Out Windows (Multi-Window Subsystem)

Foxinal allows users to detach any active terminal or SFTP session into an independent native desktop window:

- **Secondary Monitor Support**: Move any detached session window to an external display, projector, or separate workspace.
- **Native Tauri Window Management**:
  - `open_detached_window`: Spawns a dedicated native `tauri::WebviewWindow` with its own window frame, min dimensions (480x320), default size (960x640), and dynamic URL parameters (`?popout=true&tabId=...&kind=...`).
  - `focus_window`: Brings any existing detached window to the foreground when clicked from the main session tab list.
  - `close_window`: Programmatically destroys the detached window.
- **Seamless State Hand-off**:
  - Session layout trees and pane states are serialized into `localStorage` (`foxinal_popout_tab_<tabId>`).
  - Shared webview origin allows instantaneous zero-latency state restoration in the popped-out container without re-authenticating vault credentials.
- **Bi-directional Re-attachment Lifecycle**:
  - Clicking **Attach Back** in the detached window or **Re-attach to Main Window** in the main dashboard smoothly restores the session to the main workspace.
  - Inter-window communication uses Tauri events (`foxinal:reattach-session`).
  - **Graceful OS Window Close Protection**: If the user closes the detached window via the OS close button (`x`), the `beforeunload` lifecycle hook fires and re-attaches the session, preventing session state loss.

---

## Smart Clickable Links & SFTP Editor Jump

Terminal panes (`src/components/terminal-view/link-provider.ts`) register a custom xterm `ILinkProvider` plus an OSC 8 `linkHandler` that activate on `Cmd + Click` (macOS) or `Ctrl + Click` (Windows/Linux):

- **URLs (`https?://...`)**: Trims trailing punctuation (while preserving balanced parentheses) and opens the URL in the default browser via `@tauri-apps/plugin-opener`.
- **File Paths (absolute, `~/...`, relative, and `:line:col`)**: Strips optional `:line(:col)` suffixes and delegates to `useTerminalFileEditor` in `TerminalSplitHost` (both main and detached pop-out windows).
  - **Local sessions**: Resolves `~/` and relative paths via `fsHomeDir()` and opens `SftpFileEditorModal` with `{ kind: "local" }`.
  - **SSH sessions**: Connects an on-demand SFTP session via `sftpConnect(host)`, resolves `~/` and relative paths against the remote `home`, opens `SftpFileEditorModal`, and disconnects the temporary SFTP session when the modal closes.

---

## Smart Output Highlighting & Triggers

- **Settings & Presets (`src/settings/outputRules.ts`, `src/settings/settings-dialog/output-rules-section.tsx`)**: Stores built-in presets (*Errors & Panics*, *Warnings*, *Success & Ready*, *IPv4 Addresses*, *HTTP 4xx/5xx*) and user-defined regex rules in `localStorage` (`foxinal-terminal-output-rules`) with live cross-window sync.
- **Non-intrusive Highlighting (`src/components/terminal-view/output-highlighter.ts`)**: Uses `term.onWriteParsed` + `term.buffer.onBufferChange` + `term.registerMarker` / `term.registerDecoration` on the normal buffer, capped per line/batch and bounded to 400 active decorations. Highlights are dropped when the matched slice is rewritten, and all decorations are disposed while the alternate buffer is active (`vim`, `nano`, `htop`) so leftover warning colors cannot sit on top of a TUI. Returning to the normal buffer rescans and restores highlights that still match.
- **Line-Buffered Triggers (`src/components/terminal-view/output-triggers.ts`)**: Evaluates ANSI-stripped complete lines on `pty.onData` with a 2.5s per-rule cooldown, supporting `toast`, `beep` (Web Audio), and `send-text` actions.

---

## Host Health Snapshot

- **Backend Probe (`src-tauri/src/health.rs`)**: Exposes `host_health_snapshot`, `host_health_disconnect`, and `local_health_snapshot` Tauri commands backed by `HealthState` (a lightweight cached `ssh2::Session` per terminal pane ID). Executes a single POSIX probe supporting both Linux (`/proc/*`, `free`) and macOS (`sysctl`, `vm_stat`, `kern.boottime`) without requiring any remote agent.
- **Header Badge & Popover (`src/components/terminal-view/host-health-badge.tsx`, `src/lib/health.ts`)**: Polls every 20 seconds only while `active && phase === "ready"`, displaying color-coded CPU load, RAM %, Disk %, and uptime in the terminal header with a detail popover and manual refresh.

---

## Related Documentation
- [System Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/architecture.md)
- [Security & Vault](file:///Users/danial/Documents/Projects/foxinal/docs/security-and-vault.md)

