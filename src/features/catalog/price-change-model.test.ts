import type { PriceChangeDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  canCancel,
  canDecide,
  changeNote,
  decisionText,
  emptyPriceText,
  isOwnWaiting,
  savedMessage,
  savedPricesText,
  statusOf,
  whereOf,
} from "./price-change-model";

const maker = { id: "u-maker", name: "Rina" };
const checker = { id: "u-checker", name: "Karim" };

const change: PriceChangeDto = {
  id: "c1",
  variant: { id: "v1", sku: "P1", name: "Soap", productId: "p1", productName: "Soap" },
  branch: null,
  priceGroup: null,
  oldPricePaisa: 6000,
  newPricePaisa: 5500,
  effectiveAt: "2026-12-08T00:00:00.000Z",
  status: "pending_approval",
  appliedAt: null,
  reason: "Competitor price",
  failureReason: null,
  createdBy: maker,
  cancelledBy: null,
  createdAt: "2026-12-08T00:00:00.000Z",
  approvedBy: null,
  approvedAt: null,
  rejectedBy: null,
  rejectReason: null,
};

describe("price change maker-checker", () => {
  it("lets only someone else decide a waiting change", () => {
    expect(canDecide(change, checker.id)).toBe(true);
    expect(canDecide(change, maker.id)).toBe(false);
    expect(canDecide(change, null)).toBe(false);
    expect(canDecide({ ...change, status: "scheduled" }, checker.id)).toBe(false);
    expect(isOwnWaiting(change, maker.id)).toBe(true);
    expect(isOwnWaiting(change, checker.id)).toBe(false);
  });

  it("cancels a change until it applies", () => {
    expect(canCancel({ status: "pending_approval" })).toBe(true);
    expect(canCancel({ status: "scheduled" })).toBe(true);
    expect(canCancel({ status: "applied" })).toBe(false);
    expect(canCancel({ status: "rejected" })).toBe(false);
  });

  it("says who decided and why", () => {
    expect(decisionText(change)).toBeNull();
    expect(decisionText({ ...change, approvedBy: checker })).toBe("Approved by Karim");
    expect(decisionText({ ...change, rejectedBy: checker, rejectReason: "Too low" })).toBe(
      "Rejected by Karim: Too low",
    );
    expect(changeNote({ ...change, status: "applied", approvedBy: checker })).toBe(
      "Competitor price · by Rina · Approved by Karim",
    );
  });

  it("reads an empty old price by where the change applies", () => {
    expect(emptyPriceText(change)).toBe("—");
    expect(
      emptyPriceText({ branch: { id: "b", code: "MN", name: "Main" }, priceGroup: null }),
    ).toBe("Base");
  });

  it("names where a change applies", () => {
    expect(whereOf(change)).toBe("All branches");
    expect(whereOf({ branch: { id: "b", code: "MN", name: "Main" }, priceGroup: null })).toBe("MN");
    expect(whereOf({ branch: null, priceGroup: { id: "g", code: "WHL", name: "Wholesale" } })).toBe(
      "Group WHL",
    );
  });

  it("tells the maker when a change waits", () => {
    expect(savedMessage("pending_approval", "Price changed")).toMatchObject({ waiting: true });
    expect(savedMessage("applied", "Price changed")).toEqual({
      text: "Price changed",
      waiting: false,
    });
    expect(savedPricesText([{ status: "applied" }])).toBe("Saved 1 price");
    expect(savedPricesText([{ status: "pending_approval" }, { status: "pending_approval" }])).toBe(
      "Sent 2 prices for approval",
    );
    expect(savedPricesText([{ status: "applied" }, { status: "pending_approval" }])).toBe(
      "Saved 1 price; 1 price waits for approval",
    );
  });

  it("reads the status of an untyped result", () => {
    expect(statusOf({ status: "pending_approval" })).toBe("pending_approval");
    expect(statusOf({ status: "nope" })).toBeNull();
    expect(statusOf(null)).toBeNull();
    expect(statusOf("applied")).toBeNull();
  });
});
