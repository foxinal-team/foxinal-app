# Inventory & Data Management

Foxinal manages hosts and nested groups in a tree hierarchy with drag-and-drop organization, tags, search indexing, and export/import functionality.

---

## Inventory drag-and-drop

Pointer-based rearrange (not HTML5 DnD — unreliable in Tauri WebKit):

- **Start**: grip handle `onPointerDown` → arm after ~6px; multi-select drag moves selection roots (`selectionMoveRoots`)
- **Select**: click selects; ⌘/Ctrl+click toggles; Shift+click ranges; ⌘/Ctrl+A selects visible; Escape clears
- **Targets**: group cards, breadcrumb crumbs, and empty area of the current folder (`[data-fox-drop]`); resolved via `elementsFromPoint`
- **Feedback**: floating ghost (+ count badge), valid/invalid outlines, `title` reason on invalid targets, `not-allowed` cursor; breadcrumb rail while dragging
- **Hover-open**: hold ~1.1s over a valid group card to open it (then drop into empty space / crumbs)
- **Edge scroll**: pointer near top/bottom of `[data-fox-inventory-scroll]` auto-scrolls
- **Cancel**: Escape or pointercancel; invalid release is a no-op
- **Drop / paste / Move to…**: `canMoveItems` gates; success toast with **Undo**; stay in current folder (Finder-style)
- **Keyboard / menu**: Cut (⌘/Ctrl+X), Paste (⌘/Ctrl+V into current folder), context **Cut / Paste into / Move to…**
- **Modules**: `inventory-drag-utils` (hit-test / edge-scroll), `use-inventory-drag`, `use-inventory-selection`, `move-commit` (Undo toast), `inventory-interaction-context` (cards), `move-to-dialog`

---

## Data Models (`src/inventory/types.ts`)

### 1. Host (`Host`)
```typescript
interface Host {
  id: string;
  name: string;
  address: string;
  port: number;
  username: string;
  authMethod: 'password' | 'key';
  password?: string;
  privateKey?: string;
  passphrase?: string;
  parentId?: string | null;     // Group ID or null for root
  tags?: string[];
  notes?: string;
  order?: number;
  color?: string;
  osBadge?: HostOsBadge;        // Manual override or "auto"
  cloudBadge?: HostCloudBadge;  // Manual override, "auto", or "none"
  detectedOs?: DetectedOsBadge; // Auto-detected on SSH connect
  detectedCloud?: DetectedCloudBadge; // Auto-detected via local DMI/container probe
  identityId?: string | null;   // reusable identity in the vault
  jumpHostId?: string | null;  // single-hop bastion from inventory
  proxyJump?: string | null;   // raw OpenSSH ProxyJump when not linked yet
  createdAt: number;
  updatedAt: number;
}
```

### Identities
Stored beside `items` in the inventory / vault payload:

```typescript
interface Identity {
  id: string;
  name: string;
  username: string;
  authMethod: 'password' | 'key';
  password?: string;
  privateKey?: string;
  createdAt: number;
}
```

Hosts may set `identityId`. Connect, SFTP, health, and tunnels overlay the identity credentials. Editing an identity updates every linked host.

### 2. Group (`Group`)
```typescript
interface Group {
  id: string;
  name: string;
  parentId?: string | null;     // Allows nested groups
  order?: number;
  color?: string;
  isExpanded?: boolean;
}
```

---

## Import & Export (`src/inventory/transfer.ts`)

- **JSON Export**: Exports full inventory (with optional inclusion/exclusion of credentials) formatted with schema versioning. Writes directly to the user's `Downloads` folder using `write_export_file`.
- **JSON Import**: Validates schema and resolves group hierarchy collisions.
- **SSH Config Import** (`src/inventory/ssh-config.ts`, `src/inventory/ssh-import.ts`): Import dialog can read `~/.ssh/config` or another OpenSSH config. Parses `Host`, `HostName`, `User`, `Port`, `IdentityFile`, and `Include` (no globs). `Host *` supplies defaults; wildcard aliases and `Match` blocks are skipped. Concrete hosts land in an `SSH config` group in the current folder. Duplicate `user@address:port` entries are skipped. Unencrypted `IdentityFile` PEMs are copied into the host vault record; passphrase-protected or missing keys stay empty and are flagged in the preview. `ProxyJump` is stored on the imported host and linked to a matching inventory/import host when possible (first hop only). `ProxyCommand` is still reported, not applied. Known_hosts import is still separate.

---

## Related Documentation
- [Security & Vault Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/security-and-vault.md)
- [System Architecture](file:///Users/danial/Documents/Projects/foxinal/docs/architecture.md)
