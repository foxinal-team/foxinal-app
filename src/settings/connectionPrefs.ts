/** SSH keep-alive + auto-reconnect preferences (`foxinal-connection-prefs`). */

export type ConnectionPrefs = {
  /**
   * Seconds between SSH `ServerAlive` probes.
   * `0` disables client keep-alive probes.
   */
  serverAliveInterval: number;
  /** Failed probes before SSH drops the connection. */
  serverAliveCountMax: number;
  /** OpenSSH `TCPKeepAlive` (OS-level TCP probes). */
  tcpKeepAlive: boolean;
  /** After a ready SSH session drops, retry automatically. */
  autoReconnect: boolean;
  /** Max automatic reconnect attempts per disconnect streak. */
  autoReconnectMaxAttempts: number;
  /** Base delay (ms) before the first auto-reconnect; doubles each attempt. */
  autoReconnectBaseDelayMs: number;
  /** Reopen previous tabs, splits, and SFTP panes on launch. */
  restoreLastSession: boolean;
};

export const CONNECTION_PREFS_KEY = "foxinal-connection-prefs";

export const DEFAULT_CONNECTION_PREFS: ConnectionPrefs = {
  serverAliveInterval: 30,
  serverAliveCountMax: 3,
  tcpKeepAlive: true,
  autoReconnect: true,
  autoReconnectMaxAttempts: 5,
  autoReconnectBaseDelayMs: 1000,
  restoreLastSession: true,
};

export const SERVER_ALIVE_INTERVAL_MAX = 300;
export const SERVER_ALIVE_COUNT_MAX = 20;
export const AUTO_RECONNECT_ATTEMPTS_MAX = 20;
export const AUTO_RECONNECT_BASE_DELAY_MAX_MS = 30_000;
export const AUTO_RECONNECT_DELAY_CAP_MS = 30_000;

function clampInt(
  raw: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

export function normalizeConnectionPrefs(
  partial: Partial<ConnectionPrefs> | null | undefined,
): ConnectionPrefs {
  const base = DEFAULT_CONNECTION_PREFS;
  if (!partial || typeof partial !== "object") return { ...base };

  return {
    serverAliveInterval: clampInt(
      partial.serverAliveInterval,
      base.serverAliveInterval,
      0,
      SERVER_ALIVE_INTERVAL_MAX,
    ),
    serverAliveCountMax: clampInt(
      partial.serverAliveCountMax,
      base.serverAliveCountMax,
      1,
      SERVER_ALIVE_COUNT_MAX,
    ),
    tcpKeepAlive:
      typeof partial.tcpKeepAlive === "boolean"
        ? partial.tcpKeepAlive
        : base.tcpKeepAlive,
    autoReconnect:
      typeof partial.autoReconnect === "boolean"
        ? partial.autoReconnect
        : base.autoReconnect,
    autoReconnectMaxAttempts: clampInt(
      partial.autoReconnectMaxAttempts,
      base.autoReconnectMaxAttempts,
      1,
      AUTO_RECONNECT_ATTEMPTS_MAX,
    ),
    autoReconnectBaseDelayMs: clampInt(
      partial.autoReconnectBaseDelayMs,
      base.autoReconnectBaseDelayMs,
      250,
      AUTO_RECONNECT_BASE_DELAY_MAX_MS,
    ),
    restoreLastSession:
      typeof partial.restoreLastSession === "boolean"
        ? partial.restoreLastSession
        : base.restoreLastSession,
  };
}

export function loadConnectionPrefs(): ConnectionPrefs {
  try {
    const raw = localStorage.getItem(CONNECTION_PREFS_KEY);
    if (!raw) return { ...DEFAULT_CONNECTION_PREFS };
    return normalizeConnectionPrefs(
      JSON.parse(raw) as Partial<ConnectionPrefs>,
    );
  } catch {
    return { ...DEFAULT_CONNECTION_PREFS };
  }
}

export function saveConnectionPrefs(prefs: ConnectionPrefs) {
  try {
    localStorage.setItem(
      CONNECTION_PREFS_KEY,
      JSON.stringify(normalizeConnectionPrefs(prefs)),
    );
  } catch {
    // Ignore quota / private mode failures.
  }
}

/**
 * Delay before auto-reconnect attempt `attempt` (1-based).
 * Exponential backoff from base, capped.
 */
export function nextReconnectDelayMs(
  attempt: number,
  baseMs: number = DEFAULT_CONNECTION_PREFS.autoReconnectBaseDelayMs,
): number {
  const n = Math.max(1, Math.round(attempt));
  const base = Math.max(250, baseMs);
  const exp = Math.min(n - 1, 5);
  return Math.min(AUTO_RECONNECT_DELAY_CAP_MS, base * 2 ** exp);
}

/** Whether this disconnect streak should schedule another automatic try. */
export function shouldAutoReconnect(
  prefs: Pick<
    ConnectionPrefs,
    "autoReconnect" | "autoReconnectMaxAttempts"
  >,
  attemptAlreadyTried: number,
): boolean {
  if (!prefs.autoReconnect) return false;
  return attemptAlreadyTried < prefs.autoReconnectMaxAttempts;
}
