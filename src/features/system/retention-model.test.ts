import type { RetentionPolicyDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  archiveText,
  groupPolicies,
  keepText,
  lastRunCount,
  lastRunNote,
  replicaText,
} from "./retention-model";

const SECURITY_DAYS = 90;
const LEGAL_YEARS = 12;
const ONE = 1;
const LAG_SECONDS = 4.4;
const SESSIONS_REMOVED = 31;

function policy(overrides: Partial<RetentionPolicyDto>): RetentionPolicyDto {
  return {
    key: "sessions",
    dataClass: "security",
    label: "Ended sign-in sessions",
    description: "Sign-ins that ended or expired.",
    tables: ["sessions"],
    action: "delete",
    keep: { amount: SECURITY_DAYS, unit: "days" },
    settingField: "securityRecordsDays",
    ...overrides,
  };
}

describe("data retention overview (OPS-09, D-235)", () => {
  it("says how long a record is kept, and when the law fixes it", () => {
    expect(keepText(policy({}))).toBe("90 days");
    expect(keepText(policy({ keep: { amount: ONE, unit: "months" } }))).toBe("1 month");
    expect(
      keepText(
        policy({
          keep: { amount: LEGAL_YEARS, unit: "years" },
          settingField: null,
          action: "keep",
        }),
      ),
    ).toBe("12 years (by law)");
  });

  it("groups policies under their data class in the shared order, leaving empty classes out", () => {
    const groups = groupPolicies([
      policy({ key: "carts", dataClass: "transient" }),
      policy({ key: "sales", dataClass: "financial", action: "keep" }),
      policy({ key: "sessions" }),
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      "Financial and VAT records",
      "Security records",
      "Abandoned carts",
    ]);
    expect(groups[1]?.policies.map((row) => row.key)).toEqual(["sessions"]);
  });

  it("reads the last run's count per policy, or none", () => {
    const lastRun = {
      at: "2026-12-09T00:30:00.000Z",
      status: "succeeded" as const,
      counts: { sessions: SESSIONS_REMOVED },
    };
    expect(lastRunCount(lastRun, "sessions")).toBe(SESSIONS_REMOVED);
    expect(lastRunCount(lastRun, "carts")).toBeNull();
    expect(lastRunCount(null, "sessions")).toBeNull();
    expect(lastRunNote("delete", SESSIONS_REMOVED)).toBe("31 deleted in the last clean-up");
    expect(lastRunNote("redact", ONE)).toBe("1 blanked in the last clean-up");
    expect(lastRunNote("delete", null)).toBeNull();
  });

  it("describes the archive storage (OPS-06)", () => {
    expect(archiveText({ tablespace: null, afterMonths: 24, archived: 0, waiting: 0 })).toBe(
      "No archive storage is set up: every month stays on the main storage.",
    );
    expect(archiveText({ tablespace: "archive", afterMonths: 24, archived: 1, waiting: 0 })).toBe(
      "A month moves to “archive” 24 months after it ends; 1 partition there now.",
    );
    expect(archiveText({ tablespace: "archive", afterMonths: 13, archived: 40, waiting: 5 })).toBe(
      "A month moves to “archive” 13 months after it ends; 40 partitions there now. 5 partitions move on the next run.",
    );
  });

  it("says whether reports read the replica (OPS-06)", () => {
    expect(replicaText({ configured: false, lagSeconds: null, usedForReports: false })).toEqual({
      label: "Not set up; reports read the main database",
      tone: "neutral",
    });
    expect(replicaText({ configured: true, lagSeconds: null, usedForReports: false }).tone).toBe(
      "warning",
    );
    expect(
      replicaText({ configured: true, lagSeconds: LAG_SECONDS, usedForReports: true }),
    ).toEqual({ label: "Reports read it · 4 s behind", tone: "success" });
    expect(
      replicaText({ configured: true, lagSeconds: LAG_SECONDS, usedForReports: false }).label,
    ).toBe("4 s behind; reports read the main database");
  });
});
