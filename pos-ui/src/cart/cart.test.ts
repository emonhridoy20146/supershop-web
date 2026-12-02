import { describe, expect, it } from "vitest";
import {
  cartReducer,
  cartSerials,
  type CartState,
  emptyCart,
  linesMissingSerials,
  toHoldBody,
  toPricingCart,
  toSaleBody,
} from "./cart";

const add = (state: CartState, lineId: string, variantId: string, qtyMilli = 1000, extra = {}) =>
  cartReducer(state, { type: "add", lineId, variantId, qtyMilli, at: 1, ...extra });

describe("cartReducer", () => {
  it("adds a line and selects it; a second scan of the same SKU adds to it", () => {
    let cart = add(emptyCart("s1"), "l1", "v1");
    cart = add(cart, "l2", "v1", 2000);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]).toMatchObject({ id: "l1", qtyMilli: 3000 });
    expect(cart.selectedLineId).toBe("l1");
  });

  it("keeps price-embedded labels, other batches and discounted lines apart", () => {
    let cart = add(emptyCart("s1"), "l1", "v1");
    cart = cartReducer(cart, {
      type: "lineDiscount",
      lineId: "l1",
      discount: { kind: "percent", percentBp: 500 },
    });
    cart = add(cart, "l2", "v1");
    cart = add(cart, "l3", "v1", 750, { labelPricePaisa: 4500 });
    cart = add(cart, "l4", "v1", 1000, { batchId: "b2" });
    expect(cart.lines.map((line) => line.id)).toEqual(["l1", "l2", "l3", "l4"]);
  });

  it("refuses zero or broken quantities and removes a line set to zero", () => {
    let cart = add(emptyCart("s1"), "l1", "v1");
    expect(add(cart, "l2", "v2", 0)).toBe(cart);
    expect(add(cart, "l2", "v2", 1.5)).toBe(cart);
    cart = cartReducer(cart, { type: "setQty", lineId: "l1", qtyMilli: 0 });
    expect(cart.lines).toEqual([]);
    expect(cart.selectedLineId).toBeNull();
  });

  it("moves the selection to the neighbour when the selected line is removed", () => {
    let cart = add(add(add(emptyCart("s1"), "l1", "v1"), "l2", "v2"), "l3", "v3");
    cart = cartReducer(cart, { type: "select", lineId: "l2" });
    cart = cartReducer(cart, { type: "remove", lineId: "l2" });
    expect(cart.selectedLineId).toBe("l3");
    cart = cartReducer(cart, { type: "moveSelection", delta: -5 });
    expect(cart.selectedLineId).toBe("l1");
  });

  it("drops payments whenever the bill changes", () => {
    let cart = add(emptyCart("s1"), "l1", "v1");
    cart = cartReducer(cart, {
      type: "addPayment",
      payment: { method: "cash", amountPaisa: 50000 },
    });
    expect(cart.payments).toHaveLength(1);
    expect(cartReducer(cart, { type: "setQty", lineId: "l1", qtyMilli: 2000 }).payments).toEqual(
      [],
    );
    expect(cartReducer(cart, { type: "addCoupon", code: "eid10" }).payments).toEqual([]);
  });

  it("drops points and credit payments when the customer changes", () => {
    const karim = {
      id: "c1",
      code: "C1",
      name: "Karim",
      phone: null,
      groupName: null,
      pricing: { id: "c1", groupId: null },
      storeCreditPaisa: 0,
    };
    let cart = cartReducer(add(emptyCart("s1"), "l1", "v1"), { type: "customer", customer: karim });
    cart = cartReducer(cart, {
      type: "addPayment",
      payment: { method: "credit", amountPaisa: 100 },
    });
    cart = cartReducer(cart, { type: "addPayment", payment: { method: "cash", amountPaisa: 100 } });
    cart = cartReducer(cart, { type: "customer", customer: null });
    expect(cart.payments.map((payment) => payment.method)).toEqual(["cash"]);
  });

  it("normalises coupon codes and ignores repeats", () => {
    let cart = cartReducer(emptyCart("s1"), { type: "addCoupon", code: " eid10 " });
    cart = cartReducer(cart, { type: "addCoupon", code: "EID10" });
    expect(cart.couponCodes).toEqual(["EID10"]);
  });

  it("recalls a held bill and starts it without payments", () => {
    const cart = cartReducer(emptyCart("s2"), {
      type: "recall",
      at: 5,
      customer: null,
      held: {
        id: "h1",
        label: "Blue shirt",
        lineCount: 1,
        terminal: { id: "t1", code: "01" },
        cashier: { id: "u1", name: "Rina" },
        createdAt: "2026-11-30T03:00:00Z",
        cart: {
          customerId: null,
          lines: [
            {
              id: "l9",
              variantId: "v1",
              qtyMilli: 2000,
              batchId: null,
              labelPricePaisa: null,
              priceOverride: null,
              manualDiscount: null,
              counterUnitPricePaisa: null,
              serialNos: [],
            },
          ],
          charges: [],
          couponCodes: ["EID10"],
          billDiscount: null,
          payments: [],
          declinedRewardPromotionIds: [],
          buyer: { name: "Rahim Traders", address: "Station Road, Gaibandha", bin: null },
        },
      },
    });
    expect(cart).toMatchObject({
      id: "s2",
      selectedLineId: "l9",
      couponCodes: ["EID10"],
      buyer: { name: "Rahim Traders", address: "Station Road, Gaibandha", bin: null },
      recalledFrom: { id: "h1", label: "Blue shirt" },
    });
  });
});

describe("request bodies", () => {
  const cart = cartReducer(
    cartReducer(add(emptyCart("s1"), "l1", "v1", 2000), {
      type: "priceOverride",
      lineId: "l1",
      override: { pricePaisa: 9000, reason: "Torn pack", approvalId: "a1" },
    }),
    { type: "addPayment", payment: { method: "cash", amountPaisa: 20000 } },
  );

  it("prices the cart at the counter's branch and time", () => {
    expect(toPricingCart(cart, { branchId: "b1", at: "2026-11-30T03:00:00Z" })).toMatchObject({
      branchId: "b1",
      channel: "pos",
      lines: [{ id: "l1", variantId: "v1", qtyMilli: 2000 }],
      payments: [{ method: "cash", amountPaisa: 20000 }],
    });
  });

  it("sends the sale with the total the counter showed", () => {
    const body = toSaleBody(cart, 18000);
    expect(body).toMatchObject({
      id: "s1",
      expectedTotalPaisa: 18000,
      lines: [{ priceOverride: { pricePaisa: 9000, reason: "Torn pack", approvalId: "a1" } }],
      payments: [{ method: "cash", amountPaisa: 20000, reference: null }],
    });
  });

  it("sends and holds the buyer of a large tax invoice (POS-32)", () => {
    const buyer = { name: "Rahim Traders", address: "Station Road", bin: "000123456" };
    const withBuyer = cartReducer(cart, { type: "buyer", buyer });
    expect(toSaleBody(cart, 18000).buyer).toBeNull();
    expect(toSaleBody(withBuyer, 18000).buyer).toEqual(buyer);
    expect(toHoldBody(withBuyer, "h1", "Rahim").cart.buyer).toEqual(buyer);
    expect(cartReducer(withBuyer, { type: "reset", id: "s9" }).buyer).toBeNull();
  });

  it("holds the bill without its payments", () => {
    expect(toHoldBody(cart, "h1", "Rina's bill")).toMatchObject({
      id: "h1",
      label: "Rina's bill",
      cart: { payments: [], lines: [{ id: "l1" }] },
    });
  });
});

describe("serial-tracked lines (POS-24)", () => {
  const add = (state: CartState, serialNo: string, lineId = "s1") =>
    cartReducer(state, { type: "addSerial", lineId, variantId: "phone", serialNo, at: 1 });

  it("adds a piece per serial and keeps the quantity equal to the serials", () => {
    let state = add(emptyCart("c"), "imei-111");
    state = add(state, "IMEI-222", "s2");
    expect(state.lines).toHaveLength(1);
    expect(state.lines[0]).toMatchObject({ qtyMilli: 2_000, serialNos: ["IMEI-111", "IMEI-222"] });
  });

  it("refuses a serial already on the bill", () => {
    const state = add(add(emptyCart("c"), "IMEI-111"), "imei-111", "s2");
    expect(state.lines[0]?.serialNos).toEqual(["IMEI-111"]);
  });

  it("removes a serial with its piece, and the line with the last one", () => {
    let state = add(add(emptyCart("c"), "IMEI-111"), "IMEI-222");
    state = cartReducer(state, { type: "removeSerial", lineId: "s1", serialNo: "IMEI-111" });
    expect(state.lines[0]).toMatchObject({ qtyMilli: 1_000, serialNos: ["IMEI-222"] });
    state = cartReducer(state, { type: "removeSerial", lineId: "s1", serialNo: "IMEI-222" });
    expect(state.lines).toEqual([]);
  });

  it("ignores a typed quantity on a serial line", () => {
    const state = add(emptyCart("c"), "IMEI-111");
    expect(cartReducer(state, { type: "setQty", lineId: "s1", qtyMilli: 5_000 })).toBe(state);
  });

  it("sends the serials with the sale and flags pieces without one", () => {
    const state = add(emptyCart("c"), "IMEI-111");
    expect(toSaleBody(state, 0).lines[0]?.serialNos).toEqual(["IMEI-111"]);
    const plain = cartReducer(emptyCart("c"), {
      type: "add",
      lineId: "p1",
      variantId: "phone",
      qtyMilli: 2_000,
      at: 1,
    });
    expect(linesMissingSerials(plain, (id) => id === "phone").map((line) => line.id)).toEqual([
      "p1",
    ]);
    expect(linesMissingSerials(state, (id) => id === "phone")).toEqual([]);
    expect(cartSerials(state)).toEqual(new Set(["IMEI-111"]));
  });
});
