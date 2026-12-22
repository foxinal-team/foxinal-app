# UI & Styling Guidelines

Foxinal features a polished "liquid glass" interface designed with modern UI standards, high contrast readability, and fluent animations.

---

## Styling Stack

- **Framework**: [Tailwind CSS v4](https://tailwindcss.com/) (tokens in `src/index.css`)
- **UI Primitives**: Radix UI (accessible dialogs, context menus, sliders, popovers, tabs)
- **Component Library**: [shadcn/ui](https://ui.shadcn.com/) under `src/components/ui/*`
- **Iconography**: [`@tabler/icons-react`](https://tabler.io/icons) — prefer `stroke={1.75}`
- **Typography**: System UI stack for chrome (`--font-ui`); [Space Grotesk](https://fontsource.org/fonts/space-grotesk) via `@fontsource/space-grotesk` for brand wordmark / unlock hero; system monospace for terminals
- **Notifications**: [Sonner](https://sonner.emilkowal.ski/) toast system (`src/components/ui/sonner.tsx`, helpers in `src/lib/toast.ts`)

---

## Theme System

Managed via `src/hooks/useTheme.ts` (no `next-themes`):
- **Modes**: `light`, `dark`, and **`system` (default)** — stored in `localStorage` key `foxinal-theme`
- Syncs `data-theme` + `.dark` on `<html>` for shadcn `dark:` variants
- **Atmospheric Backgrounds**: `src/components/atmosphere/` renders subtle radial lighting gradients
- **Translucency & Blurs**: Uses `backdrop-blur` and calibrated alpha borders (`--surface`, dialogs)

### Design tokens (Tailwind `@theme`)

Defined in `src/index.css` — include `fox` / `fox-bright` / `fox-deep`, `ink` / `ink-muted`, `leaf`, `bg` (= background), `surface` / `surface-solid` / `surface-elevated` / `surface-hover`, `line`, plus CSS vars `--shadow-xs` / `--shadow-sm` / `--shadow-md` and `--control-h` (2.5rem) for form/toolbar height alignment.

---

## Component Guidelines

1. **Accessibility**: Use Radix primitives with proper ARIA for modals, menus, and the command palette (`role="combobox"` + `aria-activedescendant`).
2. **Keyboard Navigation**:
   - `Cmd/Ctrl+K` — Command Palette
   - `Cmd/Ctrl+,` — Settings
   - `Cmd/Ctrl+F` — Inventory search (dashboard)
   - `Cmd/Ctrl+T` — New local terminal tab
   - `Cmd/Ctrl+L` — Lock (when master password is enabled)
   - `Cmd/Ctrl+W` (macOS) / `Ctrl+Shift+W` (Linux/Windows) — Close pane/tab
   - Inventory cards: **double-click** or **Enter/Space** to open/connect
3. **Responsive Density**: Keep spacing compact for power users; prefer hit targets ≥ ~28px on primary chrome controls.
4. **Shared UI**: `Atmosphere`, `ThemeToggle` (explicit Light/Dark/System menu), `DialogIcon`, `ConnectionOverlay`, `BrandMark`, `Field` / `FieldGroup` (`src/components/ui/field.tsx`)
5. **Forms**: wrap each labeled control in `Field`. Show validation errors under the field (`error` prop). Use `noValidate` on `<form>` so native bubbles do not replace Field errors. Toasts stay for save/network failures that are not a single-field issue.

---

## Related Documentation
- [Universal Design System & Tokens](file:///Users/danial/Documents/Projects/foxinal/DESIGN.md)
- [System Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/architecture.md)
- [Terminal & PTY Subsystem](file:///Users/danial/Documents/Projects/foxinal/docs/terminal-and-pty.md)
