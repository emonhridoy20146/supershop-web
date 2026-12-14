import type { SyncPushResultDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { checkExportFile } from "./export-file";
import {
  clockLevel,
  clockText,
  countdownText,
  counterFlagsHref,
  detailEntries,
  documentHref,
  documentText,
  durationText,
  humanizeKey,
  resultText,
  syncReviewRedirect,
  unsentLevel,
  unsentText,
  uploadSummary,
} from "./model";

const TERMINAL = "0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5b";
const OTHER = "0191f6b4-1c2d-7e3f-8a9b-0c1d2e3f4a5c";
const NOW = new Date("2026-12-09T10:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

describe("unsent documents (docs/08 §7)", () => {
  it("are fine within a day, a warning after 24 hours and an alert after 7 days", () => {
    expect(unsentLevel({ unsentCount: 3, oldestUnsentAt: hoursAgo(23) }, NOW)).toBe("ok");
    expect(unsentLevel({ unsentCount: 3, oldestUnsentAt: hoursAgo(25) }, NOW)).toBe("warn");
    expect(unsentLevel({ unsentCount: 3, oldestUnsentAt: hoursAgo(7 * 24 + 1) }, NOW)).toBe(
      "alert",
    );
    expect(unsentLevel({ unsentCount: 0, oldestUnsentAt: hoursAgo(500) }, NOW)).toBe("ok");
  });

  it("say how many and how old", () => {
    expect(unsentText({ unsentCount: 12, oldestUnsentAt: hoursAgo(5) }, NOW)).toBe(
      "12 unsent, oldest 5 hours",
    );
    expect(unsentText({ unsentCount: 0, oldestUnsentAt: null }, NOW)).toBe("None");
    expect(unsentText({ unsentCount: null, oldestUnsentAt: null }, NOW)).toBe("Not reported yet");
  });

  it("ages read as minutes, hours, then days", () => {
    expect(durationText(30_000)).toBe("under a minute");
    expect(durationText(45 * 60_000)).toBe("45 min");
    expect(durationText(3_600_000)).toBe("1 hour");
    expect(durationText(30 * 3_600_000)).toBe("30 hours");
    expect(durationText(72 * 3_600_000)).toBe("3 days");
  });
});

describe("counter clock", () => {
  it("warns past five minutes either way", () => {
    expect(clockLevel(null)).toBe("ok");
    expect(clockLevel(4 * 60_000)).toBe("ok");
    expect(clockLevel(-6 * 60_000)).toBe("warn");
  });

  it("says whether the counter is behind or ahead (offset is server − counter)", () => {
    expect(clockText(6 * 60_000)).toBe("6 min behind");
    expect(clockText(-2 * 3_600_000)).toBe("2 hours ahead");
    expect(clockText(20_000)).toBe("In step");
  });
});

describe("registration code countdown", () => {
  it("counts down in minutes and seconds, then ends", () => {
    expect(countdownText("2026-12-09T10:15:00Z", NOW)).toBe("15:00");
    expect(countdownText("2026-12-09T10:00:09Z", NOW)).toBe("0:09");
    expect(countdownText("2026-12-09T10:00:00Z", NOW)).toBeNull();
  });
});

describe("review links", () => {
  it("the API's notification link opens the queue with its filters", () => {
    expect(syncReviewRedirect({ terminalId: TERMINAL, status: "open", junk: "x" })).toBe(
      `/sync-review?status=open&terminalId=${TERMINAL}`,
    );
    expect(syncReviewRedirect({})).toBe("/sync-review");
    expect(counterFlagsHref(TERMINAL)).toBe(`/sync-review?terminalId=${TERMINAL}&status=open`);
  });

  it("a flag on a stored sale links to the sale; a refused one does not", () => {
    expect(documentHref({ docType: "sale", docId: TERMINAL, kind: "price_mismatch" })).toBe(
      `/sales/${TERMINAL}`,
    );
    expect(documentHref({ docType: "sale", docId: TERMINAL, kind: "rejected" })).toBeNull();
    expect(documentHref({ docType: "shift_close", docId: TERMINAL, kind: "other" })).toBeNull();
    expect(documentText({ docType: "sale", docRef: "INV-DH-D1-2627-000123" })).toBe(
      "Sale INV-DH-D1-2627-000123",
    );
    expect(documentText({ docType: "customer", docRef: null })).toBe("New customer");
  });
});

describe("flag details", () => {
  it("read as labelled values: money, quantities, reasons, yes/no and nested objects", () => {
    const entries = detailEntries({
      expectedPaisa: 12_550,
      onHandMilli: -1500,
      reason: "bad_signature",
      userActive: false,
      line: { variantId: OTHER, soldPricePaisa: 10_000 },
      flags: ["a", "b"],
    });
    const byKey = Object.fromEntries(entries.map((entry) => [entry.key, entry]));
    expect(byKey.expectedPaisa?.label).toBe("Expected");
    expect(byKey.expectedPaisa?.value).toContain("125.50");
    expect(byKey.onHandMilli?.value).toContain("-1.5");
    expect(byKey.reason?.value).toBe("The document's signature does not match this counter's key");
    expect(byKey.userActive?.value).toBe("No");
    expect(byKey["line.variantId"]).toMatchObject({ label: "Line › Variant id", mono: true });
    expect(byKey["line.soldPricePaisa"]?.label).toBe("Line › Sold price");
    expect(byKey.flags?.value).toBe("a, b");
  });

  it("keys become words", () => {
    expect(humanizeKey("lastDocumentAt")).toBe("The counter's previous document");
    expect(humanizeKey("shift_closed_by_sync")).toBe("Shift closed by sync");
  });
});

describe("unsent export file", () => {
  const file = {
    terminalId: TERMINAL,
    exportedAt: "2026-12-09T09:00:00.000Z",
    documents: [{ id: "x" }, { id: "y" }],
    signature: "a".repeat(64),
  };

  it("is read far enough to say what it holds", () => {
    const check = checkExportFile(JSON.stringify(file), TERMINAL);
    expect(check).toMatchObject({ ok: true, documents: 2 });
    expect(checkExportFile(JSON.stringify(file), null).ok).toBe(true);
  });

  it("is refused when it is not JSON, not an export, or another counter's", () => {
    expect(checkExportFile("not json", null)).toMatchObject({ ok: false });
    expect(checkExportFile(JSON.stringify({ hello: 1 }), null)).toMatchObject({ ok: false });
    const other = checkExportFile(JSON.stringify(file), OTHER);
    expect(other.ok).toBe(false);
    expect(other.ok ? "" : other.problem).toContain("another counter");
  });
});

describe("upload results", () => {
  const result = (over: Partial<SyncPushResultDto>): SyncPushResultDto => ({
    id: TERMINAL,
    docType: "sale",
    status: "accepted",
    reason: null,
    message: null,
    rule: null,
    number: null,
    customerId: null,
    flags: [],
    ...over,
  });

  it("are counted and said in words", () => {
    const results = [
      result({}),
      result({ flags: ["price_mismatch"] }),
      result({ status: "duplicate" }),
      result({ status: "rejected", reason: "invoice_number_taken", message: "INV-1 is used" }),
    ];
    expect(uploadSummary(results)).toEqual({ accepted: 2, duplicate: 1, rejected: 1, flagged: 1 });
    expect(results.map(resultText)).toEqual([
      "Stored",
      "Stored, flagged for review",
      "Already on the server",
      "Another sale already has this invoice number: INV-1 is used",
    ]);
  });
});
