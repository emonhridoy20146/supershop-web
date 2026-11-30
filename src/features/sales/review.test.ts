import { describe, expect, it } from "vitest";
import { reviewOf, reviewReasons } from "./review";

const name = (lineId: string) => (lineId === "l1" ? "Rice 5 kg" : "A line");

describe("reviewReasons", () => {
  it("explains stock and offline flags in words", () => {
    const reasons = reviewReasons(
      {
        negativeStock: true,
        offline: {
          priceMismatch: [{ lineId: "l1", serverPaisa: 52000, counterPaisa: 50000 }],
          totalMismatch: { expectedTotalPaisa: 50000, totalPaisa: 52000 },
          unapproved: [{ message: "Discount over your limit" }],
          approvalsNotUsed: ["a1"],
          somethingNew: true,
        },
      },
      name,
    );
    expect(reasons).toEqual([
      "Sold with no stock on record: check the stock of the marked lines.",
      "Rice 5 kg: charged ৳500.00 at the offline counter; the price list said ৳520.00.",
      "The counter's total was ৳500.00; the server's is ৳520.00.",
      "Needed a manager's approval offline: Discount over your limit",
      "A manager's approval given before the outage had lapsed by upload.",
      "Offline bill: something new.",
    ]);
  });

  it("is empty without notes", () => {
    expect(reviewReasons(null, name)).toEqual([]);
  });
});

describe("reviewOf", () => {
  it("reads who cleared the sale and why", () => {
    expect(
      reviewOf({ review: { by: "u1", at: "2026-11-30T06:00:00Z", note: "Label fixed" } }),
    ).toEqual({
      at: "2026-11-30T06:00:00Z",
      note: "Label fixed",
    });
    expect(reviewOf({ negativeStock: true })).toBeNull();
  });
});
