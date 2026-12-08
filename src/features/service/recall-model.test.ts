import { describe, expect, it } from "vitest";
import {
  addNotifyResults,
  authorityNoticeState,
  disclosureBody,
  disclosureProblems,
  disclosureWhere,
  emptyDisclosure,
  missingNotices,
  notifyText,
  publicNoticeState,
  onHandTotal,
  recallBody,
  recallProblems,
  type RecallForm,
} from "./recall-model";

const ID = "019a0000-0000-7000-8000-000000000001";
const VARIANT = { id: "019a0000-0000-7000-8000-000000000002", label: "Milk 1 L" };
const BRANCH = { id: ID, name: "Main branch" };
const TWO_UNITS = 2000;
const HALF_UNIT = 500;
const SENT_FIRST = 180;
const FAILED = 3;
const UNREACHABLE = 17;
const SENT_SECOND = 40;
const FIRST = {
  sent: SENT_FIRST,
  failed: FAILED,
  unreachable: UNREACHABLE,
  remaining: SENT_SECOND,
};
const SECOND = { sent: SENT_SECOND, failed: 0, unreachable: 0, remaining: 0 };

const FORM: RecallForm = {
  reason: " Contaminated batch ",
  severity: "critical",
  customerAction: " Return it for a full refund ",
  items: [
    { key: "a", variant: VARIANT, batchNo: " B-12 " },
    { key: "b", variant: VARIANT, batchNo: "" },
  ],
};

describe("recall form", () => {
  it("needs a reason, what buyers should do and a product per row", () => {
    expect(
      recallProblems({ reason: "", severity: "minor", customerAction: "", items: [] }),
    ).toEqual({
      reason: "Say why the product is recalled",
      customerAction: "Tell buyers what to do (sent in the notice)",
      items: "Add at least one product",
    });
    expect(recallProblems({ ...FORM, items: [{ key: "a", variant: null, batchNo: "" }] })).toEqual({
      "item-0": "Choose the product",
    });
  });

  it("finds the same product and batch listed twice", () => {
    const twice = {
      ...FORM,
      items: [
        { key: "a", variant: VARIANT, batchNo: "B-12" },
        { key: "b", variant: VARIANT, batchNo: " B-12" },
      ],
    };
    expect(recallProblems(twice)).toEqual({
      "item-1": "This product and batch is listed twice",
    });
    expect(recallProblems(FORM)).toEqual({});
  });

  it("sends a missing batch as every batch", () => {
    expect(recallBody(ID, FORM)).toEqual({
      id: ID,
      reason: "Contaminated batch",
      severity: "critical",
      customerAction: "Return it for a full refund",
      items: [
        { variantId: VARIANT.id, batchNo: "B-12" },
        { variantId: VARIANT.id, batchNo: null },
      ],
    });
  });
});

describe("onHandTotal", () => {
  it("adds the blocked stock across branches", () => {
    expect(
      onHandTotal({
        onHand: [
          { branch: BRANCH, qtyMilli: TWO_UNITS },
          { branch: BRANCH, qtyMilli: HALF_UNIT },
        ],
      }),
    ).toBe(TWO_UNITS + HALF_UNIT);
    expect(onHandTotal({ onHand: [] })).toBe(0);
  });
});

describe("notify batches", () => {
  it("adds up the batches and keeps the latest remaining count", () => {
    const total = addNotifyResults(addNotifyResults(null, FIRST), SECOND);
    expect(total).toEqual({
      sent: SENT_FIRST + SENT_SECOND,
      failed: FAILED,
      unreachable: UNREACHABLE,
      remaining: 0,
    });
    expect(notifyText(FIRST)).toBe(
      "Sent 180 · failed 3 · no phone or e-mail 17 · 40 still to send",
    );
    expect(notifyText(total)).toBe("Sent 220 · failed 3 · no phone or e-mail 17 · everyone told");
  });
});

describe("recall notices", () => {
  const NOW = Date.parse("2026-12-08T10:00:00.000Z");
  const HOUR = 3_600_000;
  const OPENED = new Date(NOW - 2 * HOUR).toISOString();
  const recall = { openedAt: OPENED };

  it("starts with the authority notice, and the public one once the authority is told", () => {
    const form = emptyDisclosure({ authorityNotified: false }, NOW);
    expect(form.kind).toBe("authority");
    expect(form.madeAt).toBe("2026-12-08T16:00");
    expect(emptyDisclosure({ authorityNotified: true }, NOW).kind).toBe("public");
  });

  it("asks for who was told and how, or where the notice ran", () => {
    const authority = emptyDisclosure({ authorityNotified: false }, NOW);
    expect(disclosureProblems(authority, recall, NOW)).toEqual({
      authority: "Choose the authority",
      method: "Choose how it was told",
      recipient: "Name the office or officer",
      summary: "Say what the notice said",
    });
    const published = { ...authority, kind: "public" as const };
    expect(disclosureProblems(published, recall, NOW)).toMatchObject({
      channel: "Choose where the notice ran",
      recipient: "Name the publication or place",
    });
  });

  it("refuses a time in the future or before the recall", () => {
    const form = {
      ...emptyDisclosure({ authorityNotified: true }, NOW),
      channel: "newspaper" as const,
      recipient: "Daily Star",
      summary: "Recall notice",
    };
    expect(disclosureProblems(form, recall, NOW)).toEqual({});
    expect(disclosureProblems({ ...form, madeAt: "2026-12-08T17:00" }, recall, NOW).madeAt).toBe(
      "It cannot be in the future",
    );
    expect(disclosureProblems({ ...form, madeAt: "2026-12-08T13:00" }, recall, NOW).madeAt).toBe(
      "It cannot be before the recall was opened",
    );
  });

  it("lets a notice in the recall's first minute through, sent at the opening", () => {
    const opened = { openedAt: "2026-12-08T10:00:25.000Z" };
    const form = {
      ...emptyDisclosure({ authorityNotified: true }, NOW),
      channel: "website" as const,
      recipient: "Our website",
      summary: "Recall notice",
    };
    expect(disclosureProblems(form, opened, NOW + HOUR)).toEqual({});
    expect(disclosureBody(ID, form, opened).madeAt).toBe("2026-12-08T10:00:25.000Z");
  });

  it("sends only the fields of its kind", () => {
    const form = {
      ...emptyDisclosure({ authorityNotified: false }, NOW),
      authority: "bfsa" as const,
      method: "letter" as const,
      channel: "newspaper" as const,
      recipient: " District food safety officer ",
      reference: " ",
      summary: " Batch B-12 recalled ",
    };
    expect(disclosureBody(ID, form, recall)).toEqual({
      id: ID,
      kind: "authority",
      authority: "bfsa",
      method: "letter",
      channel: null,
      recipient: "District food safety officer",
      reference: null,
      madeAt: "2026-12-08T10:00:00.000Z",
      summary: "Batch B-12 recalled",
      fileIds: [],
    });
    expect(
      disclosureWhere({ kind: "authority", authority: "bfsa", method: "letter", channel: null }),
    ).toBe("Bangladesh Food Safety Authority · Letter");
    expect(
      disclosureWhere({ kind: "public", authority: null, method: null, channel: "in_store" }),
    ).toBe("Notice in the shops");
  });

  it("says whether the authority was told in time and what a close still needs", () => {
    const due = new Date(NOW + HOUR).toISOString();
    const late = new Date(NOW - HOUR).toISOString();
    expect(
      authorityNoticeState(
        { authorityNotified: false, authorityNoticeDueAt: due, status: "open" },
        NOW,
      ).tone,
    ).toBe("warning");
    expect(
      authorityNoticeState(
        { authorityNotified: false, authorityNoticeDueAt: late, status: "open" },
        NOW,
      ).tone,
    ).toBe("destructive");
    expect(
      authorityNoticeState(
        { authorityNotified: true, authorityNoticeDueAt: late, status: "open" },
        NOW,
      ),
    ).toEqual({ label: "Authority told", short: "Authority told", tone: "success" });
    expect(publicNoticeState({ publicNoticeGiven: false }).label).toBe("No public notice yet");
    expect(missingNotices({ authorityNotified: false, publicNoticeGiven: false })).toEqual([
      "the notice to the authority",
      "the public notice",
    ]);
    expect(missingNotices({ authorityNotified: true, publicNoticeGiven: true })).toEqual([]);
  });
});
