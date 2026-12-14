import { describe, expect, it } from "vitest";
import { isNonRetryableSshDisconnect } from "./ssh-reconnect";

describe("isNonRetryableSshDisconnect", () => {
  it("treats auth and host-key failures as non-retryable", () => {
    expect(isNonRetryableSshDisconnect("Host key verification failed")).toBe(
      true,
    );
    expect(isNonRetryableSshDisconnect("Permission denied")).toBe(true);
    expect(isNonRetryableSshDisconnect("Authentication failed")).toBe(true);
    expect(
      isNonRetryableSshDisconnect("Too many authentication failures"),
    ).toBe(true);
  });

  it("allows network drops to auto-reconnect", () => {
    expect(isNonRetryableSshDisconnect("Connection lost (exit 255).")).toBe(
      false,
    );
    expect(isNonRetryableSshDisconnect("Session ended.")).toBe(false);
    expect(isNonRetryableSshDisconnect("Connection timed out")).toBe(false);
  });
});
