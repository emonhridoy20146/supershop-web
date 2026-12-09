import type { BreachIncidentDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  breachSteps,
  closeBlock,
  deadlineText,
  dhakaInputValue,
  instantOfDhakaInput,
  linesOf,
  newRequestHref,
  requestDueText,
} from "./model";

const NOW = new Date("2026-12-09T06:00:00Z");
const user = { id: "u1", name: "Owner" };

const breach = (patch: Partial<BreachIncidentDto> = {}): BreachIncidentDto => ({
  id: "b1",
  number: "BRC-MN-2026-000001",
  title: "Lost receipt book",
  description: "A box of printed receipts went missing.",
  branch: null,
  status: "open",
  risk: null,
  dataClasses: [],
  subjectsAffected: null,
  detectedAt: "2026-12-09T00:00:00Z",
  reportedBy: user,
  authorityDueAt: "2026-12-12T00:00:00Z",
  authorityNoticeRequired: false,
  subjectsNoticeRequired: false,
  authorityNotifiedAt: null,
  authorityReference: null,
  subjectsNotifiedAt: null,
  subjectsNoticeMethod: null,
  subjectsNotified: null,
  overdue: false,
  closedAt: null,
  lessons: null,
  events: [],
  ...patch,
});

describe("requestDueText", () => {
  it("counts the days left on an open request", () => {
    expect(
      requestDueText({ dueAt: "2026-12-21T06:00:00Z", status: "received", overdue: false }, NOW),
    ).toBe("Due 21 Dec 2026 · 12 days left");
    expect(
      requestDueText({ dueAt: "2026-12-10T06:00:00Z", status: "verified", overdue: false }, NOW),
    ).toBe("Due 10 Dec 2026 · 1 day left");
  });

  it("says when it is due today or late", () => {
    expect(
      requestDueText({ dueAt: "2026-12-09T06:00:00Z", status: "received", overdue: false }, NOW),
    ).toBe("Due today");
    expect(
      requestDueText({ dueAt: "2026-12-06T06:00:00Z", status: "verified", overdue: true }, NOW),
    ).toBe("3 days late");
  });

  it("shows only the date once the request is answered", () => {
    expect(
      requestDueText({ dueAt: "2026-12-06T06:00:00Z", status: "fulfilled", overdue: false }, NOW),
    ).toBe("Due 6 Dec 2026");
  });
});

describe("breachSteps and closeBlock", () => {
  it("asks for both notices until the risk is assessed", () => {
    const steps = breachSteps(breach());
    expect(steps.map((step) => [step.key, step.done, step.needed])).toEqual([
      ["assess", false, true],
      ["authority", false, true],
      ["subjects", false, true],
      ["contain", false, true],
      ["close", false, true],
    ]);
    expect(closeBlock(breach())).toBe("Assess the risk first.");
  });

  it("drops the notices a low risk does not need", () => {
    const low = breach({ risk: "low", status: "contained" });
    expect(
      breachSteps(low)
        .filter((step) => !step.needed)
        .map((step) => step.key),
    ).toEqual(["authority", "subjects"]);
    expect(closeBlock(low)).toBeNull();
  });

  it("keeps a high-risk breach open until both notices are recorded", () => {
    const high = breach({
      risk: "high",
      status: "contained",
      authorityNoticeRequired: true,
      subjectsNoticeRequired: true,
    });
    expect(closeBlock(high)).toBe("This risk needs the authority told first.");
    expect(closeBlock({ ...high, authorityNotifiedAt: "2026-12-09T05:00:00Z" })).toBe(
      "This risk needs the people affected told first.",
    );
    expect(closeBlock({ ...high, status: "assessed" })).toBe(
      "Record the breach as contained first.",
    );
  });
});

describe("deadlineText", () => {
  it("counts the hours to the authority deadline", () => {
    expect(deadlineText(breach(), NOW)).toEqual({
      text: "If the risk needs it, tell the authority by 12 Dec 2026, 6:00 AM · 66 hours left",
      tone: "neutral",
    });
    expect(
      deadlineText(
        breach({
          risk: "medium",
          authorityNoticeRequired: true,
          authorityDueAt: "2026-12-09T10:00:00Z",
        }),
        NOW,
      ).tone,
    ).toBe("warning");
  });

  it("says when the deadline has passed or no notice is needed", () => {
    expect(
      deadlineText(
        breach({
          risk: "high",
          authorityNoticeRequired: true,
          authorityDueAt: "2026-12-09T03:00:00Z",
        }),
        NOW,
      ),
    ).toEqual({ text: "3 hours late: tell the authority now", tone: "destructive" });
    expect(deadlineText(breach({ risk: "low" }), NOW).text).toBe(
      "Low risk: the authority need not be told",
    );
  });
});

describe("helpers", () => {
  it("splits recipients one per line without blanks or repeats", () => {
    expect(linesOf(" SMS gateway \n\nCourier\nSMS gateway")).toEqual(["SMS gateway", "Courier"]);
  });

  it("links the request form to the customer", () => {
    expect(newRequestHref("c1")).toBe("/compliance/privacy/requests/new?customerId=c1");
  });

  it("reads and writes breach times in Dhaka time", () => {
    expect(dhakaInputValue(NOW)).toBe("2026-12-09T12:00");
    expect(instantOfDhakaInput("2026-12-09T12:00")).toBe("2026-12-09T06:00:00.000Z");
    expect(instantOfDhakaInput("")).toBeNull();
  });
});
