import type { PublicOrderPaymentDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  canRetry,
  heldText,
  onlinePaymentNote,
  PAY_POLL_LIMIT,
  payPath,
  shouldPoll,
} from "./online-payment";

const page: PublicOrderPaymentDto = {
  shop: "SuperShop",
  orderNumber: "ON-MN-2627-000001",
  branch: "Main branch",
  status: "awaiting",
  amountPaisa: 50_000,
  paidPaisa: 0,
  heldPaisa: 0,
  payBy: "2026-12-07T13:00:00Z",
  gateways: ["bkash", "nagad"],
  intent: null,
};
const attempt = (status: NonNullable<PublicOrderPaymentDto["intent"]>["status"]) => ({
  ...page,
  intent: { id: "i1", provider: "bkash" as const, status, redirectUrl: null, failureReason: null },
});

describe("online order payment", () => {
  it("keeps the browser on this site for the pay link", () => {
    expect(payPath("http://localhost:3000/pay/ab12cd?attempt=1")).toBe("/pay/ab12cd?attempt=1");
    expect(payPath("https://shop.example/orders/1")).toBeNull();
    expect(payPath("not a url")).toBeNull();
    expect(payPath(null)).toBeNull();
  });

  it("asks again only while the gateway has not answered", () => {
    expect(shouldPoll(attempt("pending"), 0)).toBe(true);
    expect(shouldPoll(attempt("created"), PAY_POLL_LIMIT - 1)).toBe(true);
    expect(shouldPoll(attempt("pending"), PAY_POLL_LIMIT)).toBe(false);
    expect(shouldPoll(attempt("paid"), 0)).toBe(false);
    expect(shouldPoll(page, 0)).toBe(false);
    expect(shouldPoll({ ...attempt("pending"), status: "paid" }, 0)).toBe(false);
  });

  it("offers another try after a failed attempt", () => {
    expect(canRetry(page)).toBe(true);
    expect(canRetry(attempt("failed"))).toBe(true);
    expect(canRetry(attempt("pending"))).toBe(false);
    expect(canRetry({ ...page, status: "expired" })).toBe(false);
  });

  it("says where the payment stands", () => {
    const base = {
      amountPaisa: 1,
      paidPaisa: 0,
      appliedPaisa: 0,
      refundedPaisa: 0,
      heldPaisa: 0,
      payBy: null,
      payUrl: null,
    };
    expect(onlinePaymentNote({ ...base, status: "awaiting" })).toMatch(/Pay now/);
    expect(onlinePaymentNote({ ...base, status: "expired" })).toMatch(/cancelled/);
    expect(onlinePaymentNote({ ...base, status: "held" })).toMatch(/Only what is packed is taken/);
  });
});

describe("heldText", () => {
  it("says how much is held and that only what is picked is taken", () => {
    expect(heldText(110_000)).toBe(
      "৳1,100.00 is held on your account. Nothing is taken until the order is packed, and then only what was picked; the rest is released.",
    );
  });
});
