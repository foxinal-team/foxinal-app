# SFTP & Local Filesystem Subsystem

Foxinal features a dual-pane file manager supporting side-by-side local filesystem browsing and remote SSH/SFTP transfers.

---

## Technical Stack

- **Backend**: Rust [`ssh2`](https://crates.io/crates/ssh2) crate compiled with `vendored-openssl`, standard library filesystem (`std::fs`).
- **Frontend**: [`src/sftp/SftpView.tsx`](file:///Users/danial/Documents/Projects/foxinal/src/sftp/SftpView.tsx) and [`src/sftp/SftpPane.tsx`](file:///Users/danial/Documents/Projects/foxinal/src/sftp/SftpPane.tsx).
- **IPC Client**: [`src/sftp/api.ts`](file:///Users/danial/Documents/Projects/foxinal/src/sftp/api.ts).

---

## Capabilities

### 1. Dual-Pane Operations
- **Left / Right Panes**: Each pane can independently represent a local directory or a remote SFTP connection.
- **Jump hosts**: SFTP (and health probes) reach a host through its linked bastion using an in-process local forward over the jump SSH session.
- **SSH switch**: Header **SSH** opens a terminal on the active remote SFTP host; from an SSH tab, **SFTP** opens the explorer on that host.
- **Navigation**: Path breadcrumbs, parent directory jumping, hidden files toggle, path input bar, and sorting (name, size, modification date, type).
- **File Management**: Create folder, create file, rename, delete (recursive for directories).

### 2. File Transfers & Drag-and-Drop
- Drag-and-drop between panes (Local to Remote, Remote to Local, Remote to Remote, Local to Local).
- Chunked streaming with real-time transfer progress emitted to frontend:
  - Event: `sftp:transfer-progress`
  - Payload: Transferred bytes, total bytes, speed, current item name.
- Non-blocking asynchronous transfers running in Rust background threads.
- Transfer cancellation support via `cancel_sftp_transfer` using atomic cancellation tokens.

### 3. Built-in Text & Code Editor
- **CodeMirror 6 Engine**: Fast, native code editor supporting syntax highlighting for NGINX, Shell/Bash, YAML, Dockerfile, `.env`, JSON, Python, JS/TS, HTML, CSS, SQL, Rust, Markdown, and plain text.
- **Editor Features**: Line numbers, active line highlight, line wrap toggle, find & replace (`Cmd/Ctrl + F`), bracket matching, auto-indentation, and live cursor position statistics.
- **Direct Remote Save**: Stream edited file buffers directly back to the server or local disk with `Cmd/Ctrl + S`.
- **Safety Safeguards**:
  - Binary file detection prevents editing non-UTF8/binary files to avoid data corruption.
  - Large file protection loads up to 5 MB with read-only warning.
  - Unsaved changes confirmation dialog prevents accidental loss.

### 4. Permissions & Ownership Inspector (`chmod` / `chown`)
- **Visual 3x3 Permission Matrix**: Interactive Read / Write / Execute toggles for Owner (User), Group, and Others (Public).
- **Two-Way Octal Synchronization**: Live synchronized octal codes (`0755`, `0644`, `0600`, `0777`) with real-time numeric validation and symbolic mode notation badges (`drwxr-xr-x`).
- **Quick Presets**: 1-click presets for common file modes (`644`, `755`, `600`, `777`) and directory modes (`755`, `700`, `775`, `777`).
- **Recursive Directory Application**: Batch apply permissions and ownership recursively to all child files and subdirectories with `-R`.
- **Remote Ownership (`chown`)**: Modify owner user and group on remote servers.
- **SSH Sudo Elevation Fallback**:
  - When standard SFTP `setstat` encounters permission denial (`SSH_FX_PERMISSION_DENIED`), the inspector enables superuser elevation.
  - Opens companion SSH channel to execute `sudo -S chmod` / `sudo -S chown` with password piping to stdin.
  - Zero-knowledge ephemeral password handling: Sudo passwords are kept strictly in memory during execution and never persisted to disk or logs.

### 5. Built-in Quick Image Viewer
- **Instant Preview**: Directly view remote SFTP and local image files (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.svg`, `.ico`, `.bmp`, `.avif`).
- **Base64 Binary Streaming**: Streams binary image data over SFTP with automatic MIME-type detection.
- **Image Metadata**: Displays natural image pixel resolution (`width × height px`), formatted file size, and format tag.
- **Smart Dispatch**: Double-clicking or right-clicking images automatically opens the Image Viewer instead of the text editor.

---

## Backend Commands Reference (`src-tauri/src/sftp/`)

| Command | Description |
|---|---|
| `fs_home_dir` | Get the user's local home directory |
| `fs_list_dir` | List files and directories at a local path |
| `fs_mkdir` / `fs_create_file` | Create directories or empty files locally |
| `fs_remove` / `fs_rename` | Delete or rename local filesystem entries |
| `fs_read_text_file` | Read local text file with UTF-8 and binary detection |
| `fs_read_image` | Read local image file as Base64 data URL with MIME type detection |
| `fs_write_text_file` | Write edited text file to local disk |
| `fs_get_properties` | Query local file metadata, permissions, UID/GID, and timestamps |
| `fs_set_permissions` | Apply permissions (`chmod`) to local files or directories |
| `sftp_connect` | Establish an authenticated SFTP session (key or password) |
| `sftp_disconnect` | Terminate and clean up an active SFTP session |
| `sftp_home_dir` | Resolve remote user's home directory (`.` or `pwd`) |
| `sftp_list_dir` | List directory contents on remote server |
| `sftp_mkdir` / `sftp_create_file` | Create remote directories or files (with optional `sudo -S` elevation) |
| `sftp_remove` / `sftp_rename` | Remove or rename remote files/directories (with optional `sudo -S` elevation) |
| `sftp_read_text_file` | Read remote file contents over SFTP |
| `sftp_read_image` | Read remote image file as Base64 data URL over SFTP |
| `sftp_write_text_file` | Write edited text buffer back to remote SFTP destination (with optional `sudo -S` staging) |
| `sftp_get_properties` | Query remote file metadata, permissions mode, UID/GID, and owner names |
| `sftp_set_permissions` | Set remote file/directory permissions mode with optional recursive flag |
| `sftp_set_ownership` | Modify remote file owner and group (`chown`) |
| `sftp_sudo_exec` | Execute elevated remote commands using `sudo -S` over an SSH channel |
| `transfer_entries` | Execute batch file transfers with progress reporting and optional `sudo -S` elevation on source/destination |
| `cancel_sftp_transfer` | Cancel ongoing transfer task |

---

## Related Documentation
- [System Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/architecture.md)
- [Security & Vault Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/security-and-vault.md)
