# Foxinal — Product Roadmap & Feature Tracking

> **Living Document**: This roadmap outlines planned, in-progress, and completed capabilities for Foxinal. Whenever a feature is implemented, updated, or re-prioritized, this file **MUST** be updated to reflect the latest status.

---

## 🎯 Legend & Status Indicators

- `[x]` **Completed**: Shipped and available in production.
- `[/]` **In Progress**: Currently under active development.
- `[ ]` **Planned**: Scheduled for upcoming releases.

---

## 🧭 Milestone Overview

```
├── ⚡ Phase 1: Terminal & Session Power-Ups
├── 🔒 Phase 2: Advanced SSH & Network Tunnels
├── 📂 Phase 3: SFTP & Remote File Operations
├── 🏷️ Phase 4: Organization, Tagging & Productivity
├── 🚀 Phase 5: Power Diagnostics & Ecosystem Integration
└── 🌐 Phase 6: Platforms, Collaboration & AI (later)
```

> Remaining SSH-client capabilities (sync, identities, tunnels, snippets, extra protocols, mobile, teams) are tracked below. Foxinal stays local-first / user-owned; cloud sync is optional and self-hosted where possible.

---

## 1. Terminal & Session Management

| Status | Feature | Description | Target |
| :---: | :--- | :--- | :---: |
| `[x]` | **Xterm.js WebGL/Canvas Terminal** | Fast native PTY terminal emulator with customizable font family, size, line height, cursor styles, and scrollback limit. | v1.0 |
| `[x]` | **Local OS Shell & SSH Sessions** | Multi-session tabbed manager supporting local shells and password/key-based SSH connections. | v1.0 |
| `[x]` | **SSH Host Key Verification & Trust Flow** | Automated known_hosts handling with verification failure dialog and trust reset capability. | v1.1 |
| `[x]` | **Terminal Split Panes (Horizontal / Vertical)** | Split terminal views side-by-side or stacked within the same session tab with draggable resizers and active pane focus. | v1.4 |
| `[x]` | **Terminal Scrollback Search Bar (`Cmd/Ctrl + F`)** | Real-time buffer search with regex, case sensitivity, whole word matching, and jump-to-match navigation. | v1.4 |
| `[x]` | **Detach Terminal / Pop-Out Windows (🔥 High Importance)** | Pop out any active terminal or SFTP tab into an independent, multi-window native desktop frame with seamless session detachment and re-attachment. | v1.4 |
| `[ ]` | **Multi-Exec / Broadcast Input** | Broadcast keystrokes and shell commands simultaneously across multiple selected server tabs. | v1.4 |
| `[x]` | **SSH Keep-Alive & Auto-Reconnect** | Configurable `ServerAliveInterval` / `CountMax` / `TCPKeepAlive` in Settings; auto-reconnect with backoff + Cancel after a ready SSH session drops. | v1.4 |
| `[ ]` | **Terminal Session Logging** | Toggle logging raw or formatted session output to local files for audits and compliance. | v1.4 |
| `[x]` | **Smart Clickable Links & SFTP Editor Jump** | `Cmd/Ctrl + Click` on remote file paths in terminal output to immediately open and edit them in the built-in SFTP editor, plus clickable URLs. | v1.4 |
| `[ ]` | **Tab Color Tags, Custom Emojis & Renaming** | Right-click any active terminal or SFTP tab to assign custom color tags (e.g., Red for PROD, Green for DEV), emojis, and custom labels. | v1.4 |
| `[ ]` | **Connect Scripts & Auto-Tmux on Login** | Execute automated startup commands, environment activations, or auto-attach tmux sessions upon connection. | v1.4 |
| `[ ]` | **Saved Workspaces** | Save / restore named sets of open tabs, splits, and SFTP panes. | v1.5 |
| `[x]` | **Restore Last Session** | On launch, reopen the previous tabs, splits, and SFTP panes without requiring a named workspace. Toggle in Settings → Terminal. | v1.8 |
| `[ ]` | **Shared Shell History & Terminal Autocomplete** | Persist and reuse command history across sessions with local autocomplete for commands, paths, snippets, and saved sudo passwords. | v1.5 |
| `[ ]` | **Custom Keybindings & Shortcut Manager** | User-configurable keyboard hotkeys for tab navigation, pane splitting, and custom actions. | v1.5 |
| `[x]` | **Smart Output Highlighting & Triggers** | Auto regex syntax highlighting for errors, IP addresses, URLs, and custom keyword alerts/actions. | v1.5 |
| `[x]` | **Terminal Font & Theme Presets** | Built-in terminal font list, size, and color themes in Settings. | v1.5 |
| `[ ]` | **Custom Font Family & Theme Editor** | Type any installed font family and edit / import a custom terminal color theme. | v1.5 |
| `[ ]` | **Focus Mode** | Hide inventory chrome and keep a distraction-free terminal or SFTP workspace. | v1.5 |
| `[ ]` | **Terminal Side Panel** | Side panel for snippets, shell history, and the active host’s connection details. | v1.5 |
| `[ ]` | **Session Log Bookmarks** | Bookmark notable points inside saved session logs for later review. | v1.5 |
| `[ ]` | **UI Localization** | Translate the app UI, starting with high-demand languages such as Chinese. | v1.5 |
| `[ ]` | **Quake / Dropdown Global Hotkey Terminal** | Summon a floating quick-terminal scratchpad from anywhere in the OS via global hotkey. | v1.5 |
| `[ ]` | **ZMODEM (`rz` / `sz`) File Transfer Integration** | Direct file upload and download within the active terminal stream without switching views. | v1.5 |
| `[ ]` | **SSH Compression** | Optional SSH compression for slow or high-latency links. | v1.5 |
| `[ ]` | **X11 Forwarding** | Forward remote GUI apps over SSH (`ssh -X` / `-Y`) when a local X server is available. | v1.5 |

---

## 2. Advanced SSH & Network Tunneling

| Status | Feature | Description | Target |
| :---: | :--- | :--- | :--- |
| `[x]` | **Password & Private Key Auth** | Supports raw PEM private keys, password auth, and auto-generated temporary key files (`0600`). | v1.0 |
| `[x]` | **Reusable Identities / Credential Profiles** | First-class identities (username + password or key) reusable across many hosts — not embedded only inside each host card. | v1.8 |
| `[x]` | **SSH Port Forwarding / Tunnels Manager** | Visual manager for Local (`-L`), Remote (`-R`), and Dynamic SOCKS5 (`-D`) port forwards with live status; saved tunnels open without a full shell. | v1.8 |
| `[x]` | **Jump Host / ProxyJump / Bastion Support** | Connect to private subnet servers through a Bastion / Gateway host (`ProxyJump bastion.example.com`). Single hop for SSH, SFTP, health, and tunnels. | v1.8 |
| `[ ]` | **Multi-Hop Jump Host Chains** | Reach a target through an ordered chain of jump hosts, not only a single bastion. | v1.4 |
| `[ ]` | **ProxyCommand** | Connect through a custom `ProxyCommand` helper when a jump host alone is not enough. | v1.4 |
| `[ ]` | **HTTP / SOCKS5 Proxy** | Route SSH and SFTP through an HTTP or SOCKS5 proxy, including group-level defaults. | v1.4 |
| `[ ]` | **Agent Forwarding (`-A`)** | Forward local `ssh-agent` through jump hosts so destination auth uses the client agent without copying keys. | v1.4 |
| `[x]` | **Import from `~/.ssh/config`** | Import OpenSSH config hosts (`Host` / `HostName` / `User` / `Port` / `IdentityFile` / `Include`) into an `SSH config` group, with preview and duplicate skip. | v1.8 |
| `[ ]` | **Import from `known_hosts`** | Import OpenSSH `known_hosts` entries into Foxinal’s app-scoped trusted hosts list. | v1.8 |
| `[ ]` | **Import from PuTTY, MobaXterm, SecureCRT & CSV** | Import saved sessions from other SSH clients and a documented CSV template. | v1.8 |
| `[ ]` | **SSH Key Pair Generator & 1-Click `ssh-copy-id`** | Built-in key generator with automated public key deployment to remote servers. Support Ed25519, ECDSA, RSA, security-key (`sk-*`), and post-quantum (`ml-dsa`) types where the server allows. | v1.4 |
| `[x]` | **Known Hosts Manager UI** | Browse / search / remove entries in Foxinal’s `ssh_known_hosts` with SHA256 fingerprints (Settings → Security); richer than accept-new overlay alone. | v1.8 |
| `[ ]` | **SSH Certificates** | Support OpenSSH certificate identities for hosts that use CA-signed user/host certs, including short-lived / just-in-time certs. | v1.5 |
| `[ ]` | **SSH Agent & Hardware Security Keys** | Native integration with system `ssh-agent`, 1Password SSH Agent, and YubiKey (PKCS#11 / FIDO2). | v1.5 |
| `[ ]` | **Keyboard-Interactive & 2FA Prompts** | Handle OTP, TOTP, and other keyboard-interactive challenges during SSH login. | v1.5 |
| `[ ]` | **Device-Bound SSH Passkeys** | Optional device-bound keys whose private material never leaves the machine. | v1.5 |
| `[ ]` | **Mosh (Mobile Shell) Protocol Support** | Roaming-friendly sessions that gracefully survive Wi-Fi hops, IP roaming, and high-latency mobile networks. | v1.5 |
| `[ ]` | **Serial (COM/USB) & Telnet Connections** | Direct connections to embedded devices, Raspberry Pis, switches, and serial consoles (`/dev/tty.*`, `COM*`). | v1.5 |
| `[ ]` | **Per-Protocol Host Settings** | One inventory host can carry separate ports and credentials for SSH, SFTP, Mosh, Telnet, and serial. | v1.5 |

---

## 3. SFTP & Remote File Management

| Status | Feature | Description | Target |
| :---: | :--- | :--- | :--- |
| `[x]` | **Dual-Pane Local/Remote Explorer** | Dual-pane file manager with real-time transfer progress, cancellation, file/folder creation, and deletion. | v1.1 |
| `[x]` | **Pointer Drag-and-Drop Transfers** | Drag files and folders across local and remote panes with live ghost preview and drop targets. | v1.1 |
| `[x]` | **Single-Line Smooth Breadcrumb Nav** | Horizontal auto-scrolling breadcrumbs preventing header overflow in deep directories. | v1.1 |
| `[x]` | **Built-in Quick Text & Code Editor** | View and edit remote configuration files (`nginx.conf`, `.env`, YAML) directly in-app with syntax highlighting. | v1.2 |
| `[x]` | **Permissions & Ownership Modal (`chmod`/`chown`)** | Right-click inspector to modify octal permissions (`755`, `644`, `600`), ownership (`chown`), and SSH sudo elevation fallback. | v1.3 |
| `[ ]` | **Remote Archive & Extract (`.tar.gz`, `.zip`, `.tar.bz2`)** | Right-click context actions to compress or extract archives directly on the remote server via SSH. | v1.4 |
| `[ ]` | **Background Transfer Queue & Speed Controls** | Non-blocking transfer manager with pause/resume, retry failed transfers, and bandwidth throttling. | v1.4 |
| `[ ]` | **Desktop OS Drag-and-Drop** | Drag files directly between native Finder / File Explorer and Foxinal SFTP panes. | v1.4 |
| `[x]` | **SFTP ↔ SSH One-Click Switch** | From an open SFTP session, jump to a terminal on the same host, and the reverse, without reconnecting by hand. | v1.8 |
| `[ ]` | **SFTP Copy / Paste Across Panes & Windows** | Copy files in one pane or pop-out window and paste them into another host or local folder. | v1.5 |
| `[ ]` | **Synchronized Dual-Pane Browsing** | Lock navigation between local and remote explorer panes for seamless website and directory mirror navigation. | v1.5 |
| `[ ]` | **External Editor Watcher ("Edit in VS Code / Local IDE")** | Open remote files in local desktop editors with automatic background upload on save. | v1.5 |
| `[ ]` | **File Diff & Comparison View** | Side-by-side visual diff comparison between local and remote files before overwriting. | v1.5 |

---

## 4. Organization, Tagging & Productivity

| Status | Feature | Description | Target |
| :---: | :--- | :--- | :--- |
| `[x]` | **Nested Group Hierarchy & Drag-to-Move** | Nested folders + pointer drag (multi-select, hover-open, edge-scroll, Undo, Cut/Paste / Move to…). | v1.0 |
| `[x]` | **Live Search & Instant Filtering** | Real-time search with group-aware location badges and keyboard shortcut (`Cmd/Ctrl + F`). | v1.0 |
| `[x]` | **List & Adaptive Grid Views** | Switch between high-density list and structured card grid views. | v1.1 |
| `[x]` | **JSON Export & Import** | Full inventory export and safe merging into root or sub-groups. | v1.0 |
| `[x]` | **Command Palette (`Cmd/Ctrl + K`)** | Universal spotlight launcher to jump to any host, switch sessions, run snippets, or toggle settings. | v1.1 |
| `[ ]` | **Curated Theme Gallery & Live Switcher** | 1-click theme gallery with live instant preview across both the application UI and Xterm terminal palettes (*Catppuccin, Tokyo Night, Dracula, Nord, Gruvbox, One Dark*). | v1.4 |
| `[x]` | **Reusable Keychain** | Identities store passwords and keys in the local vault. Rotate a secret once and every host that references that identity uses the new credentials. | v1.8 |
| `[ ]` | **Host Tags & Labels** | Free-form tags on hosts for search and filters, separate from nested groups. | v1.4 |
| `[ ]` | **Command Snippets & Quick Scripts** | Library of reusable shell scripts with variable placeholder prompts (e.g. `docker logs {{container}}`). | v1.4 |
| `[ ]` | **Snippet Packages** | Group related snippets into named packages by task, OS, or environment. | v1.4 |
| `[ ]` | **Startup Snippets & Snippet Multi-Exec** | Run a snippet automatically on connect; execute one snippet across multiple selected hosts/sessions. | v1.4 |
| `[ ]` | **Scheduled Snippets** | Run a saved snippet on a local schedule against selected hosts. | v1.5 |
| `[ ]` | **Server Notes & Markdown Runbooks Drawer** | Slide-out host drawer for saving cheat-sheets, architecture notes, and troubleshooting runbooks. | v1.4 |
| `[x]` | **Distro & Cloud Visual Badges** | Auto-detect or select visual icons/badges for Linux distros (Ubuntu, Debian, Alpine, Arch) and cloud providers (AWS, GCP, Proxmox). | v1.5 |
| `[ ]` | **Environment Color Badges & Production Safeguards** | Tag hosts with `PROD`, `STAGING`, `DEV` badges and optional confirm prompts for destructive commands. | v1.4 |
| `[ ]` | **Custom Host Environment Variables** | Define custom environment variables preset per host or group. | v1.4 |
| `[ ]` | **Group-Level Connection Defaults** | Inherit port, identity, jump host, proxy, env, and startup snippet from a parent group onto child hosts. | v1.4 |
| `[ ]` | **Cloud Provider Host Import** | Import / refresh hosts from AWS, Google Cloud, DigitalOcean, Azure (and similar) APIs into inventory. | v1.5 |

---

## 5. Security & Vault

| Status | Feature | Description | Target |
| :---: | :--- | :--- | :--- |
| `[x]` | **AES-256-GCM / PBKDF2 Vault** | 600,000 PBKDF2 iterations, hardware Web Crypto API, zero-knowledge local encryption. | v1.0 |
| `[x]` | **Master Password & Auto-Lock Timer** | Configurable inactivity timeout and window blur auto-lock. | v1.0 |
| `[x]` | **Safe In-Memory Session Storage** | Decrypted master key remains strictly in memory; never written to disk or logs. | v1.0 |
| `[ ]` | **Encrypted Remote Backup / Sync (Self-Hosted)** | Zero-knowledge vault sync via user-owned WebDAV, local folder, or S3 bucket — cross-device host/key/snippet sync with no required vendor cloud. | v1.4 |
| `[ ]` | **OS Keychain / Recovery Key** | Store vault wrapping keys in the OS keychain; optional recovery key for master-password loss. | v1.5 |
| `[ ]` | **Biometric Unlock (Touch ID / Windows Hello)** | Quick biometric unlock using OS secure enclave / keychain. | v1.5 |
| `[ ]` | **PIN Lock** | Optional short PIN unlock after the vault has already been opened with the master password on this device. | v1.5 |
| `[ ]` | **Saved Sudo Passwords** | Store per-host sudo passwords in the vault for elevation prompts and autocomplete, never in logs. | v1.5 |

---

## 6. System Diagnostics & Container Insights

| Status | Feature | Description | Target |
| :---: | :--- | :--- | :--- |
| `[x]` | **Host Health Snapshot** | Lightweight, non-intrusive status widget on connection showing CPU load, RAM usage, disk space, and uptime. | v1.4 |
| `[ ]` | **Process & Port Inspector** | Quick view of listening ports and running remote processes on connected servers. | v1.4 |
| `[ ]` | **Docker & Container Explorer / Shell Attach** | Visual remote Docker container manager to inspect statuses, stream container logs, and launch 1-click container shells. | v1.5 |
| `[ ]` | **Kubernetes Pod Shell** | Pick a cluster context, namespace, and pod, then open an exec shell from the same inventory. | v1.5 |

---

## 7. Platforms, Collaboration & AI

| Status | Feature | Description | Target |
| :---: | :--- | :--- | :---: |
| `[ ]` | **AI Command Assist (Optional, Local/BYO Key)** | Natural-language → shell suggestions and optional autocomplete; user-supplied API key or fully disable — no required vendor AI. | v1.5 |
| `[ ]` | **Windows Desktop Build** | Ship installers for Windows alongside the current macOS and Linux builds. | v1.5 |
| `[ ]` | **RDP Sessions** | Optional remote desktop sessions for Windows hosts, kept separate from the SSH/SFTP core. | v2.0 |
| `[ ]` | **Live Shared Terminal (Pairing)** | Invite a teammate to view / co-type in a session for troubleshooting (opt-in, ephemeral). | v2.0 |
| `[ ]` | **Team / Shared Vaults (Self-Hosted)** | Share encrypted host inventories and snippets with a team via user-owned sync backend + membership roles (view / edit). | v2.0 |
| `[ ]` | **Multiple Vaults & Access Control** | Separate personal and team vaults, with view / edit roles on a user-owned backend. | v2.0 |
| `[ ]` | **Shared Team Session Logs** | Optional team-visible session logs for handover and audit, stored on a user-owned backend. | v2.0 |
| `[ ]` | **Privileged Access Gateway** | Connect through PAM / bastion products that issue short-lived credentials, without storing those secrets in chat or tickets. | v2.0 |
| `[ ]` | **Mobile Apps (iOS / Android / iPad)** | Native or shared-webview clients for SSH/SFTP against the same local or synced vault. | v2.0 |

---

## 📝 Maintenance Instructions

Whenever you implement a feature from this roadmap:
1. Mark the item as completed (`[x]`).
2. If version numbering changes, update the Target column.
3. If new feature requests or architectural ideas emerge, append them to the appropriate section.
