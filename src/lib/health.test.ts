import { describe, expect, it } from "vitest";
import {
  calcUsagePercent,
  formatHealthBytes,
  formatUptimeShort,
  severityForLoad,
  severityForPercent,
} from "./health";

describe("host health helpers", () => {
  it("computes usage percentage and clamps bounds", () => {
    expect(calcUsagePercent(null, 100)).toBeNull();
    expect(calcUsagePercent(50, 0)).toBeNull();
    expect(calcUsagePercent(4096, 8192)).toBe(50);
    expect(calcUsagePercent(9000, 8192)).toBe(100);
  });

  it("classifies percentage and load severities", () => {
    expect(severityForPercent(45)).toBe("normal");
    expect(severityForPercent(85)).toBe("warn");
    expect(severityForPercent(95)).toBe("critical");

    expect(severityForLoad(1.0, 4)).toBe("normal");
    expect(severityForLoad(3.6, 4)).toBe("warn");
    expect(severityForLoad(6.0, 4)).toBe("critical");
  });

  it("formats bytes and uptime concisely", () => {
    expect(formatHealthBytes(512 * 1024 * 1024)).toBe("512M");
    expect(formatHealthBytes(4.5 * 1024 ** 3)).toBe("4.5G");
    expect(formatUptimeShort(300)).toBe("5m");
    expect(formatUptimeShort(3 * 3600 + 15 * 60)).toBe("3h 15m");
    expect(formatUptimeShort(14 * 86400 + 3 * 3600)).toBe("14d 3h");
  });
});
