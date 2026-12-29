# Architecture & System Design

Foxinal is a local-first desktop SSH & SFTP client built on **Tauri ~2.12** (Rust, `tao` ≥ 0.37.2 so macOS Objective-C exceptions can unwind) and **Next.js 16 Static Export / React 19** (TypeScript). It delivers native performance and deep OS integration while retaining a modern web-based UI.

---

## High-Level Topology

```
+-----------------------------------------------------------------------+
|                         Frontend (Webview)                           |
|  React 19 · TypeScript · Tailwind CSS v4 · xterm.js · shadcn/ui      |
|                                                                       |
|  [Inventory Store]   [Vault / Security]   [Terminal View]   [SFTP]   |
+-----------------------------------+-----------------------------------+
                                    |
                          Tauri IPC / Events
                                    |
+-----------------------------------+-----------------------------------+
|                           Backend (Rust)                              |
|  Tauri 2 Core · tauri-plugin-pty · ssh2 · arboard · std::fs           |
|                                                                       |
|  [PTY / Shell Manager]    [SSH Launch Config]    [SFTP Engine]        |
|  [App-Scoped Known Hosts] [Clipboard Manager]    [Filesystem Bridge]  |
+-----------------------------------------------------------------------+
```

---

## Directory Structure

```
foxinal/
├── src/                          # Frontend Application Code
│   ├── app/                      # Next.js App Router (Static Export)
│   │   ├── _components/
│   │   │   └── foxinal-app/      # Client-only AppShell (unlock & dashboard)
│   │   ├── layout.tsx            # Root layout, single <main>, fonts & Toaster
│   │   └── page.tsx              # Thin client entry rendering FoxinalApp
│   ├── components/               # Shared UI (folder-per-component: <name>/index.tsx)
│   │   ├── dashboard/            # Main workspace orchestrator & private _components/
│   │   │   ├── _components/      # header, inventory-cards/{shell,group,host}, inventory-view, session-tabs
│   │   │   ├── index.tsx         # Thin orchestrator & dialog host
│   │   │   ├── inventory-drag-utils.ts
│   │   │   ├── inventory-interaction-context.tsx  # Card/view interaction bus
│   │   │   ├── use-inventory-drag.ts
│   │   │   ├── use-inventory-selection.ts         # Select / cut / paste / Move to…
│   │   │   └── use-session-tabs.ts
│   │   ├── terminal-view/        # Multi-tab xterm.js terminal emulator
│   │   ├── terminal-split-host/  # Recursive terminal pane splitting
│   │   ├── connection-overlay/   # Floating connection status / loader
│   │   ├── theme-toggle/         # Dark / Light / System switcher
│   │   └── ui/                   # shadcn / Radix primitives (flat)
│   ├── inventory/                # Host & Group inventory logic
│   │   ├── store.ts              # LocalStorage inventory persistence
│   │   ├── types.ts              # Type definitions + move/selection helpers
│   │   ├── move-commit.ts        # Shared move toast + Undo commit path
│   │   ├── move-to-dialog/       # Keyboard/menu destination picker
│   │   ├── transfer.ts           # Import / export serializers & parsers
│   │   ├── ssh-config.ts         # OpenSSH config parser
│   │   ├── ssh-import.ts         # SSH config preview + host mapping
│   │   ├── connect.ts            # Resolve identity + jump host before connect
│   │   ├── identities-view/      # Reusable credential profiles
│   │   └── useInventory.ts       # React hook for CRUD & tree operations
│   ├── tunnels/                  # Saved port forwards, tunnels view, create/edit dialog
│   ├── security/                 # Encryption & Vault implementation
│   │   ├── vault.ts              # AES-GCM / PBKDF2 encryption engine
│   │   ├── masterPassword.ts     # Master password validation & hash
│   │   ├── session.ts            # In-memory unlocked session state
│   │   └── prefs.ts              # Auto-lock / security settings
│   ├── settings/                 # App & Terminal Preferences
│   │   ├── SettingsDialog.tsx    # Comprehensive settings modal
│   │   └── terminalPrefs.ts      # Fonts, themes, cursor, scrollback
│   ├── sftp/                     # Dual-pane SFTP Explorer
│   │   ├── SftpView.tsx          # Dual-pane layout & state coordination
│   │   ├── SftpPane.tsx          # Single-pane filesystem / SFTP browser
│   │   ├── SftpHostPicker.tsx    # Host selection modal for SFTP
│   │   └── api.ts                # Frontend IPC wrapper for Rust SFTP
│   ├── app/                      # Next.js App Router (Static Export)
│   │   ├── layout.tsx            # Root layout, fonts, theme-init & Toaster
│   │   └── page.tsx              # Client-only entry rendering App
│   ├── hooks/                    # Custom React hooks (locks, themes)
│   ├── lib/                      # Utilities, updates, toast notifications
│   ├── App.tsx                   # Main root view & tab switcher
│   └── index.css                 # Global CSS & Tailwind v4 variables
├── src-tauri/                    # Tauri 2 Rust Backend
│   ├── src/
│   │   ├── lib.rs                # Tauri command registrations & SSH setup
│   │   ├── main.rs               # Binary entrypoint
│   │   └── sftp/                 # SFTP engine & filesystem bridge
│   │       ├── mod.rs            # SftpState, SSH session establishment & exports
│   │       ├── types.rs          # Shared DTOs & transfer progress tracker
│   │       ├── helpers.rs        # Formatting, path, quoting & shell helpers
│   │       ├── local.rs          # Local filesystem Tauri commands
│   │       ├── remote.rs         # Remote SFTP/SSH Tauri commands
│   │       ├── transfer.rs       # Tar/SFTP file & directory transfer engine
│   │       └── tests.rs          # SFTP & local filesystem unit tests
│   ├── crates/
│   │   └── tauri-plugin-pty/     # Custom embedded PTY plugin crate
│   ├── capabilities/             # Tauri 2 permission capabilities
│   └── Cargo.toml                # Rust dependencies & crate configuration
├── scripts/                      # Build & release automation scripts
│   └── set-version.mjs           # Semver bumping script
├── docs/                         # Project documentation
└── AGENTS.md                     # Agent entrypoint & guidelines
```

---

## Core Subsystems

### 1. Tauri IPC Bridge
The frontend interacts with the Rust backend via Tauri's `invoke` API and listens to backend progress streams via Tauri `listen` events:
- **Terminal PTY**: Uses `tauri-plugin-pty` commands (`spawn`, `write`, `read`, `resize`, `kill`) to interact with native PTY processes.
- **SSH Launcher**: Prepares arguments, generates scoped known_hosts flags, and creates secure temporary keys.
- **SFTP Engine**: Manages concurrent remote SSH2 sessions and streams progress events (`sftp:transfer-progress`) back to the frontend.
- **System Integrations**: Native clipboard handling (`arboard`) and dialog triggers (`tauri-plugin-dialog`).

### 2. State & Persistence
- **Local-First**: Inventory data (hosts, groups, identities) is persisted in the browser `localStorage` or encrypted inside the vault payload. Saved tunnels live in `foxinal-tunnels` (host ids only). Last-session restore stores tab/host ids, never passwords or keys.
- **Session Memory**: Unlocked vault credentials remain in frontend memory during an active session and are wiped immediately upon lock or window unload.
- **Custom Known-Hosts**: Foxinal maintains its own isolated `ssh_known_hosts` file under the application data directory (`app_data_dir()`), preventing conflicts with the user's global `~/.ssh/known_hosts`. Settings → Security exposes list/remove/clear-all via `known_hosts.rs` IPC.

---

## Related Documentation
- [Terminal & PTY Subsystem](file:///Users/danial/Documents/Projects/foxinal/docs/terminal-and-pty.md)
- [SFTP Subsystem](file:///Users/danial/Documents/Projects/foxinal/docs/sftp.md)
- [Security & Vault Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/security-and-vault.md)
- [Inventory & Data Models](file:///Users/danial/Documents/Projects/foxinal/docs/inventory-and-data.md)
- [UI & Styling Guidelines](file:///Users/danial/Documents/Projects/foxinal/docs/ui-and-styling.md)
- [Development & Build Workflows](file:///Users/danial/Documents/Projects/foxinal/docs/development-workflow.md)
