import type { HealthProblemDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { areaLevel, formatBytes, formatUptime, latencyText, runTook } from "./health-model";

const KB = 1024;
const MB = KB * KB;
const GB = MB * KB;
const HALF = 0.5;
const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;
const LATENCY_MS = 12.4;

const PROBLEMS: readonly HealthProblemDto[] = [
  { area: "backup", level: "warning", code: "restore_test_stale", message: "Old restore test" },
  { area: "backup", level: "critical", code: "backup_stale", message: "No backup for 30 hours" },
  { area: "terminals", level: "warning", code: "terminal_offline", message: "1 till offline" },
];

describe("system health model", () => {
  it("takes the worst level of an area", () => {
    expect(areaLevel(PROBLEMS, "backup")).toBe("critical");
    expect(areaLevel(PROBLEMS, "terminals")).toBe("warning");
    expect(areaLevel(PROBLEMS, "api")).toBe("ok");
  });

  it("writes sizes in the largest whole unit", () => {
    expect(formatBytes(0)).toBe("0 bytes");
    expect(formatBytes(1)).toBe("1 byte");
    expect(formatBytes(800)).toBe("800 bytes");
    expect(formatBytes(312 * MB)).toBe("312 MB");
    expect(formatBytes(GB + HALF * GB)).toBe("1.5 GB");
  });

  it("writes uptime in the two largest units", () => {
    expect(formatUptime(3 * DAY + 4 * HOUR + 5 * MINUTE)).toBe("3 days 4 hours");
    expect(formatUptime(DAY)).toBe("1 day");
    expect(formatUptime(5 * HOUR + 12 * MINUTE)).toBe("5 hours 12 minutes");
    expect(formatUptime(12 * MINUTE + 30)).toBe("12 minutes");
    expect(formatUptime(30)).toBe("under a minute");
  });

  it("says how long a backup took and the round trip", () => {
    const startedAt = "2026-12-09T01:00:00.000Z";
    expect(runTook({ startedAt, finishedAt: "2026-12-09T01:04:12.000Z" })).toBe("4 min 12 s");
    expect(runTook({ startedAt, finishedAt: "2026-12-09T01:00:38.000Z" })).toBe("38 s");
    expect(runTook({ startedAt, finishedAt: "2026-12-09T01:02:00.000Z" })).toBe("2 min");
    expect(latencyText(LATENCY_MS)).toBe("12 ms");
  });
});
