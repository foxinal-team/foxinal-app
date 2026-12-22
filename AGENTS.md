# Foxinal — AI Agent Index & Rules

> **Agent Instruction**: This file is a lightweight entrypoint. **Do not read all documentation files upfront.** Inspect this index and only read the specific topic file in [`docs/`](docs/) relevant to your current task.

Workspace parent (product + shared agent rules): [`../AGENTS.md`](../AGENTS.md)

---

## 1. Documentation Router

Read the document below that matches what you are working on:

| Topic / Task                                                   | Relevant File                                              |
| -------------------------------------------------------------- | ---------------------------------------------------------- |
| Architecture, IPC flow, directory structure                    | [`docs/architecture.md`](docs/architecture.md)             |
| Terminal, PTY, SSH arguments, host keys                        | [`docs/terminal-and-pty.md`](docs/terminal-and-pty.md)     |
| SFTP, file transfers, dual-pane explorer, Rust `ssh2`          | [`docs/sftp.md`](docs/sftp.md)                             |
| Vault, encryption (AES-GCM/PBKDF2), master password, auto-lock | [`docs/security-and-vault.md`](docs/security-and-vault.md) |
| Hosts, groups, import/export, data models                      | [`docs/inventory-and-data.md`](docs/inventory-and-data.md) |
| UI components, Tailwind CSS v4, themes, styling                | [`docs/ui-and-styling.md`](docs/ui-and-styling.md)         |
| Frontend style guide & folder conventions                      | [`docs/style-guide/README.md`](docs/style-guide/README.md) · [`.cursor/rules/`](.cursor/rules) |
| Build commands, dependencies, version bumping                  | [`docs/development-workflow.md`](docs/development-workflow.md) |
| Feature roadmap, planned capabilities, milestone tracking      | [`docs/roadmap.md`](docs/roadmap.md)                       |

---

## 2. Mandatory Rules for Agents

1. **Keep Docs in Sync**:
   - Whenever you add features, modify existing behavior, alter IPC commands, or change data schemas, **you MUST update the corresponding file(s) in `docs/`** as part of your task.
   - If a new architectural area or subsystem is created, add a corresponding document in `docs/` and add its row to the router table above.

2. **Local-First & Zero-Knowledge**:
   - Never add cloud sync, telemetry, or remote dependencies that transmit host data or credentials.

3. **Security Discipline**:
   - Never write plaintext secrets or private keys to persistent storage or unmasked logs.
   - Temporary private key files must use `0600` permissions on Unix and be deleted immediately after PTY spawn.

4. **IPC & Backend Integrity**:
   - Keep Tauri commands non-blocking (`async` / `spawn_blocking`).
   - Register all new commands in `src-tauri/src/lib.rs` and update permission capabilities if required.

5. **UI & Code Standards**:
   - Next.js Static Export (`output: "export"`) + React 19 + TypeScript (strict mode).
   - Tailwind CSS v4 + Radix UI / shadcn (`src/components/ui/*`) + Tabler Icons (`@tabler/icons-react`).
   - Follow folder-per-component (`<name>/index.tsx`), named exports (except Next route files), single `<main>` in `src/app/layout.tsx`, and `.cursor/rules/*.mdc` conventions.
   - Forms follow Apple HIG patterns on Foxinal tokens: visible labels (not placeholder-only), `FORM_STACK_CLASS` (`gap-4`) between fields, secondary `hint` under the control (replaced by under-field `error` while invalid), short format-shaped placeholders. Password fields stay empty (no bullet/value-like placeholders); use `hint` for optional/length guidance. Password vs SSH key uses shared `AuthMethodToggle`. Longer explanations use `Field` / `FieldGroup` `help` (`FieldHelp` ? popover) — not a one-off info popover.

6. **Tests with the change**:
   - Forms and dialogs need colocated process tests (first keystroke, cloned parent props, under-field errors, successful save). See `.cursor/rules/testing.mdc`.

7. **Check After Code Changes**:
   - After edits, run `pnpm typecheck`, `pnpm test`, `cargo check --manifest-path src-tauri/Cargo.toml --all-targets`, and `pnpm test:rust`.
   - If startup or native compile can be affected, run `pnpm tauri dev` or workspace `./dev.sh app` and confirm there are no `warning:` / `error:` lines.
   - Do not leave the task with unresolved compiler or test warnings.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
