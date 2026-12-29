# Development & Build Workflows

Guidelines for setting up the environment, running the app locally, adding features, and building distribution packages for macOS and Linux.

---

## Prerequisites

- **Node.js**: LTS (v20+)
- **Package Manager**: [pnpm](https://pnpm.io/)
- **Rust**: Latest stable toolchain (`rustup update stable`); Tauri 2.12 needs rustc ≥ 1.90
- **Tauri Prerequisites**: See [Tauri 2 Prerequisites](https://tauri.app/start/prerequisites/)
- **Tauri line**: keep Rust `tauri` / `tauri-build` and JS `@tauri-apps/api` / `@tauri-apps/cli` on **2.12** (`~2.12` / `~2.7`). That pulls `tao` ≥ 0.37.2, which stops the macOS 27 Writing Tools `sendEvent:` abort. Do not `cargo update` onto 2.13+ without an explicit upgrade.
- **OpenSSH**: `ssh` and `ssh-keygen` available on system `PATH`

---

## Commands

### Development
```bash
# Install frontend dependencies
pnpm install

# Run full desktop app (Frontend + Rust Backend + PTY)
pnpm tauri dev

# Run frontend-only (UI layout development without native PTY/SSH)
pnpm dev
```

### Testing
```bash
# Run all frontend tests (Vitest + React Testing Library)
pnpm test

# Run frontend tests with coverage report (v8 coverage)
pnpm test:coverage

# Run frontend tests in interactive watch mode
pnpm test:watch

# Run Rust backend unit tests
pnpm test:rust
# or directly via cargo:
cargo test --manifest-path src-tauri/Cargo.toml
```

Frontend unit tests enforce strict code quality thresholds (minimum 80% line and function coverage) across inventory management, vault encryption, SFTP client APIs, terminal sessions, and core dialogs.

Form and dialog tests live next to the component (`<name>.test.tsx`). Cover the process: first keystroke shows no field error, a parent re-render with a cloned entity keeps in-progress input, invalid submit shows the error under the field, typing clears that error, and a valid save succeeds.

### Building & Packaging
```bash
# Type check and build web assets
pnpm build

# Build native installers and executables
pnpm tauri build
```
Built binaries and installers are output to:
`src-tauri/target/release/bundle/` (e.g. `.dmg` on macOS, `.AppImage` / `.deb` / `.rpm` on Linux).

---

## Versioning & Releases

Use the included helper script to synchronize versions across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`:

```bash
# Bump semantic versions
pnpm version:patch
pnpm version:minor
pnpm version:major

# Set explicit version
node scripts/set-version.mjs 1.2.0
```

---

## Related Documentation
- [System Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/architecture.md)
- [Agent & Contributor Guide](../AGENTS.md)
