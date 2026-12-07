import type { FeatureFlagDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { defaultOf, flagBody, flagForm, flagProblems, flagSummary } from "./flags-model";
import {
  clockText,
  secondsLeft,
  sessionStateText,
  viewAsBody,
  viewAsProblems,
} from "./view-as-model";

const MAIN = { id: "b1", name: "Main branch" };
const BOGURA = { id: "b2", name: "Bogura" };
const THIRD = { id: "b3", name: "Sherpur" };

const FLAG: FeatureFlagDto = {
  key: "web.analyticsWorkspace",
  label: "Analytics workspace",
  description: "The workspace.",
  enforcedBy: "client",
  defaultEnabled: true,
  enabled: true,
  branches: [{ branch: BOGURA, enabled: false }],
  updatedBy: null,
  updatedAt: null,
};

const FIVE_MINUTES_S = 300;
const NINETY_ONE_S = 91;
const MS = 1_000;
const NOW = Date.parse("2026-12-08T10:00:00Z");

describe("feature flags", () => {
  it("reads a flag into the form and back, sending only the exceptions", () => {
    const form = flagForm(FLAG, [MAIN, BOGURA, THIRD]);
    expect(form.branches).toEqual({ b1: "follow", b2: "off", b3: "follow" });
    expect(flagProblems(form)).toEqual({ note: "Say why, for the audit log" });
    const changed = { ...form, branches: { ...form.branches, b3: "on" as const }, note: " Pilot " };
    expect(flagBody(changed)).toEqual({
      enabled: true,
      branches: [
        { branchId: "b2", enabled: false },
        { branchId: "b3", enabled: true },
      ],
      note: "Pilot",
    });
  });

  it("sums the flag up", () => {
    expect(flagSummary({ enabled: true, branches: [] })).toBe("On everywhere");
    expect(flagSummary(FLAG)).toBe("On, off at Bogura");
    expect(
      flagSummary({
        enabled: false,
        branches: [
          { branch: MAIN, enabled: true },
          { branch: BOGURA, enabled: true },
        ],
      }),
    ).toBe("Off, on at 2 branches");
    // An exception that matches the business changes nothing.
    expect(flagSummary({ enabled: true, branches: [{ branch: MAIN, enabled: true }] })).toBe(
      "On everywhere",
    );
    expect(defaultOf("web.executiveDrilldown")).toBe(true);
  });
});

describe("view as user", () => {
  it("needs a reason and a length the API takes", () => {
    expect(viewAsProblems({ reason: "short", minutes: "90" })).toEqual({
      reason: "Say why in at least 10 characters (the user is told)",
      minutes: "Between 5 and 60 minutes",
    });
    expect(viewAsProblems({ reason: "Cannot find the count screen", minutes: "15" })).toEqual({});
    expect(viewAsBody("u1", { reason: " Cannot find it here ", minutes: "15" })).toEqual({
      userId: "u1",
      reason: "Cannot find it here",
      minutes: 15,
    });
  });

  it("counts down and names the outcome", () => {
    const endsAt = new Date(NOW + FIVE_MINUTES_S * MS).toISOString();
    expect(secondsLeft(endsAt, NOW)).toBe(FIVE_MINUTES_S);
    expect(secondsLeft(endsAt, NOW + (FIVE_MINUTES_S + 1) * MS)).toBe(0);
    expect(clockText(NINETY_ONE_S)).toBe("1:31");
    expect(sessionStateText({ active: true, endReason: null })).toBe("Live");
    expect(sessionStateText({ active: false, endReason: "expired" })).toBe("Time ran out");
  });
});
