# Security & Vault Architecture

Foxinal implements a **Local-First, Zero-Knowledge** security model. Sensitive data (passwords, private keys, host credentials) is never transmitted to any cloud or external service.

---

## Cryptographic Specifications

All client-side cryptographic routines utilize the standard **Web Crypto API** (`crypto.subtle`):

- **Key Derivation**: PBKDF2 with SHA-256
  - Iterations: 100,000 rounds
  - Salt: Cryptographically secure random 16-byte salt (`crypto.getRandomValues`)
  - Output: 256-bit AES-GCM key material (kept in memory only after unlock)
- **Password verifier** (stored under `foxinal-master-password`):
  - Record version **2**: `hash = SHA-256(PBKDF2 bits)` — one-way; the AES key is **not** recoverable from storage
  - Legacy version **1**: `hash` was raw PBKDF2 bits (same as the AES key). On successful unlock, records are rewritten to v2 without re-encrypting the vault
- **Symmetric Encryption**: AES-GCM (256-bit key)
  - Initialization Vector (IV): Unique 12-byte random IV per encryption operation
  - Tag Length: 128-bit authentication tag
  - Ciphertext key: `foxinal-inventory-vault`

---

## Vault Modes

1. **Unencrypted Mode (Default / Personal)**:
   - Inventory is stored in `localStorage` under `foxinal-inventory`.
   - Optimized for single-user trusted personal workstations.
2. **Encrypted Vault Mode**:
   - Master Password is set by the user (Settings → Security).
   - Verifier + salt + iterations live in `foxinal-master-password` (never the AES key itself on v2).
   - The entire inventory (hosts, groups, and identities) is serialized to JSON, encrypted with AES-GCM, and stored as `foxinal-inventory-vault`.
   - Plaintext `foxinal-inventory` is wiped when encryption is enabled.

---

## Security Policies & Auto-Lock

Configured in `src/security/prefs.ts` and `src/hooks/useLockGuards.ts`:

- **Idle Timeout**: Automatically locks the vault after a configurable period of inactivity.
- **Lock on App Hide**: Locks when the document becomes hidden (not `window.blur` — false-triggers in Tauri).
- **Memory Clearing**: Lock clears the in-memory `CryptoKey` / unlocked React state (Dashboard unmounts), closes all detached `popout-*` windows, and wipes popout secrets held in Rust memory.
- **Pop-out sessions**: Tab layout may be cached in `localStorage` **without** passwords/private keys; credentials for detached windows are kept only in the Rust `PopoutSecretStore` until reattach, close, or lock.
- **Host keys**: Terminal OpenSSH and SFTP/health (`ssh2`) share Foxinal’s app-data `ssh_known_hosts` with accept-new TOFU; mismatches surface as host key verification failures (Trust & retry clears the entry). Manage accepted keys in **Settings → Security → Trusted hosts** (list / search / remove / clear all with SHA256 fingerprints).
- **Clipboard Management**: Uses `arboard` in Rust for clipboard read/write without webview permission popups.

---

## Related Documentation

- [Inventory & Data Models](./inventory-and-data.md)
- [System Architecture](./architecture.md)
