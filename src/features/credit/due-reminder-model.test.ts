import type { DueReminderSentDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { dueReminderOutcome } from "./due-reminder-model";

const SENT: DueReminderSentDto = {
  amountPaisa: 120_000,
  dueDate: "2026-12-11",
  overdue: false,
  balancePaisa: 340_000,
  sms: { to: "01711111111", status: "sent" },
};

describe("due reminder outcome", () => {
  it("says what was due and the balance", () => {
    const outcome = dueReminderOutcome(SENT);
    expect(outcome.tone).toBe("sent");
    expect(outcome.text).toMatch(/^Reminder sent to 01711.?111111: /);
    expect(outcome.text).toContain("1,200.00 due on 11 Dec 2026");
    expect(outcome.text).toContain("balance ৳3,400.00");
  });
  it("words an overdue amount", () => {
    expect(dueReminderOutcome({ ...SENT, overdue: true }).text).toContain("overdue since 11 Dec");
  });
  it("counts a queued SMS as sent", () => {
    expect(dueReminderOutcome({ ...SENT, sms: { ...SENT.sms, status: "queued" } }).tone).toBe(
      "sent",
    );
  });
  it("warns when the SMS failed or was skipped", () => {
    const failed = dueReminderOutcome({ ...SENT, sms: { ...SENT.sms, status: "failed" } });
    expect(failed.tone).toBe("warning");
    expect(failed.text).toContain("not delivered to the SMS gateway");
    const skipped = dueReminderOutcome({ ...SENT, sms: { ...SENT.sms, status: "skipped" } });
    expect(skipped.tone).toBe("warning");
    expect(skipped.text).toContain("was not sent; the SMS log shows why");
  });
});
