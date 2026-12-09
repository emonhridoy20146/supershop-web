import { describe, expect, it } from "vitest";
import {
  durationText,
  ipAllowListSummary,
  minutesOf,
  rangesText,
  readRanges,
  roleLifetimesSummary,
  withClient,
} from "./access-rules-model";

describe("back-office allow-list and role sign-in lifetimes (06 §12a, D-232)", () => {
  it("reads the ranges box one per line or comma and writes it back", () => {
    expect(readRanges(" 203.0.113.7\n\n203.0.113.0/24, 2001:db8::/32 \n")).toEqual([
      "203.0.113.7",
      "203.0.113.0/24",
      "2001:db8::/32",
    ]);
    expect(
      rangesText({ enabled: true, ranges: ["10.0.0.1", "10.0.0.0/8"], clients: ["web"] }),
    ).toBe("10.0.0.1\n10.0.0.0/8");
  });

  it("keeps the session kinds in their fixed order", () => {
    expect(withClient(["mobile"], "web", true)).toEqual(["web", "mobile"]);
    expect(withClient(["web", "desktop"], "web", false)).toEqual(["desktop"]);
  });

  it("words the allow-list", () => {
    expect(ipAllowListSummary({ enabled: false, ranges: ["10.0.0.1"], clients: ["web"] })).toBe(
      "Off: staff may sign in from any network",
    );
    expect(
      ipAllowListSummary({ enabled: true, ranges: ["10.0.0.1"], clients: ["web", "desktop"] }),
    ).toBe("On: 1 address or range · Browser back office and web POS, Desktop tills");
    expect(
      ipAllowListSummary({ enabled: true, ranges: ["10.0.0.1", "10.0.0.2"], clients: ["web"] }),
    ).toBe("On: 2 addresses or ranges · Browser back office and web POS");
  });

  it("words the lifetimes in minutes, hours or days", () => {
    expect(durationText(240)).toBe("4 h");
    expect(durationText(4320)).toBe("3 days");
    expect(durationText(1440)).toBe("1 day");
    expect(durationText(90)).toBe("90 min");
    expect(roleLifetimesSummary([{ role: "owner", idleMinutes: 240, absoluteMinutes: 4320 }])).toBe(
      "Owner: 4 h idle, 3 days in all",
    );
    expect(roleLifetimesSummary([])).toBe(
      "No role: staff sessions last 12 h idle and 7 days in all",
    );
  });

  it("reads typed minutes, refusing anything but a whole number", () => {
    expect(minutesOf(" 240 ")).toBe(240);
    expect(minutesOf("4h")).toBeNaN();
    expect(minutesOf("")).toBeNaN();
  });
});
