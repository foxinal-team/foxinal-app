import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CONNECTION_PREFS,
  loadConnectionPrefs,
  nextReconnectDelayMs,
  normalizeConnectionPrefs,
  saveConnectionPrefs,
  shouldAutoReconnect,
} from "./connectionPrefs";

describe("connection preferences", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns defaults on empty storage", () => {
    expect(loadConnectionPrefs()).toEqual(DEFAULT_CONNECTION_PREFS);
  });

  it("normalizes and clamps out-of-range values", () => {
    const normalized = normalizeConnectionPrefs({
      serverAliveInterval: 999,
      serverAliveCountMax: 0,
      autoReconnectMaxAttempts: 100,
      autoReconnectBaseDelayMs: 10,
      tcpKeepAlive: false,
      autoReconnect: false,
    });
    expect(normalized.serverAliveInterval).toBe(300);
    expect(normalized.serverAliveCountMax).toBe(1);
    expect(normalized.autoReconnectMaxAttempts).toBe(20);
    expect(normalized.autoReconnectBaseDelayMs).toBe(250);
    expect(normalized.tcpKeepAlive).toBe(false);
    expect(normalized.autoReconnect).toBe(false);
  });

  it("persists round-trip", () => {
    const prefs = normalizeConnectionPrefs({
      serverAliveInterval: 15,
      serverAliveCountMax: 5,
      tcpKeepAlive: false,
      autoReconnect: false,
      autoReconnectMaxAttempts: 3,
      autoReconnectBaseDelayMs: 2000,
    });
    saveConnectionPrefs(prefs);
    expect(loadConnectionPrefs()).toEqual(prefs);
  });

  it("computes exponential reconnect delay with cap", () => {
    expect(nextReconnectDelayMs(1, 1000)).toBe(1000);
    expect(nextReconnectDelayMs(2, 1000)).toBe(2000);
    expect(nextReconnectDelayMs(3, 1000)).toBe(4000);
    expect(nextReconnectDelayMs(10, 1000)).toBe(30_000);
  });

  it("gates auto-reconnect by flag and attempt budget", () => {
    expect(
      shouldAutoReconnect(
        { autoReconnect: true, autoReconnectMaxAttempts: 5 },
        0,
      ),
    ).toBe(true);
    expect(
      shouldAutoReconnect(
        { autoReconnect: true, autoReconnectMaxAttempts: 5 },
        5,
      ),
    ).toBe(false);
    expect(
      shouldAutoReconnect(
        { autoReconnect: false, autoReconnectMaxAttempts: 5 },
        0,
      ),
    ).toBe(false);
  });
});
