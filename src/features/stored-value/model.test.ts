import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  batchRows,
  cardAction,
  cardAdjustBody,
  cardAdjustProblems,
  complimentaryBody,
  complimentaryProblems,
  emptyAdjustForm,
  emptyComplimentaryForm,
  emptyMoneyMoveForm,
  emptySaleForm,
  emptyWalletAdjustForm,
  formatCardNumber,
  hasSaleProblems,
  newSaleLine,
  readCardNumber,
  refHref,
  roomLeft,
  saleBody,
  saleProblems,
  saleTotal,
  topupProblems,
  walletAdjustBody,
  walletAdjustProblems,
  withdrawBody,
  withdrawProblems,
} from "./model";

const ID = "01a29000-0000-7000-8000-000000000001";
const CUSTOMER = "01a29000-0000-7000-8000-000000000002";
const CARD = "1234567890123456";

describe("card numbers", () => {
  it("groups and reads numbers like the API", () => {
    expect(formatCardNumber(CARD)).toBe("1234 5678 9012 3456");
    expect(readCardNumber("1234-5678 9012 3456")).toEqual({ code: CARD });
    expect(readCardNumber("1234")).toEqual({ problem: "A gift card number has 16 digits" });
  });

  it("blocks active cards and unblocks blocked ones", () => {
    expect(cardAction("active")).toBe("block");
    expect(cardAction("blocked")).toBe("unblock");
    expect(cardAction("expired")).toBeNull();
    expect(cardAction("inactive")).toBeNull();
  });
});

describe("selling cards", () => {
  it("checks each line, duplicates and the reference", () => {
    const empty = emptySaleForm("a");
    expect(saleProblems(empty, ID).lines).toEqual({
      0: { code: undefined, amount: "Enter the amount to load" },
    });
    const printed = {
      ...newSaleLine("b"),
      kind: "printed" as const,
      code: CARD,
      amount: paisa(50_000),
    };
    const twice = { ...empty, lines: [printed, { ...printed, key: "c" }] };
    expect(saleProblems(twice, ID).lines[1]?.code).toBe("This card is in the list twice");
    const byBkash = { ...empty, lines: [printed], method: "bkash" as const };
    expect(saleProblems(byBkash, ID).reference).toBe("Give the transaction or approval reference");
    const ready = { ...byBkash, reference: " TX1 " };
    expect(hasSaleProblems(saleProblems(ready, ID))).toBe(false);
    expect(saleBody(ready, ID)).toEqual({
      id: ID,
      cards: [{ code: CARD, amountPaisa: 50_000 }],
      customerId: null,
      method: "bkash",
      reference: "TX1",
      notes: null,
    });
  });

  it("totals with the shared money functions", () => {
    const lines = [
      { ...newSaleLine("a"), amount: paisa(50_000) },
      { ...newSaleLine("b"), amount: paisa(25_050) },
      newSaleLine("c"),
    ];
    expect(saleTotal(lines)).toBe(75_050);
    expect(saleBody({ ...emptySaleForm("a"), lines }, ID).cards[0]?.code).toBeNull();
  });
});

describe("back office", () => {
  it("issues complimentary cards with a reason", () => {
    expect(complimentaryProblems(emptyComplimentaryForm(), ID)).toMatchObject({
      amount: expect.any(String),
      reason: expect.any(String),
    });
    const form = { ...emptyComplimentaryForm(), amount: paisa(20_000), reason: " Goodwill " };
    expect(complimentaryProblems(form, ID)).toEqual({});
    expect(complimentaryBody(form, ID)).toMatchObject({ code: null, reason: "Goodwill" });
  });

  it("signs card corrections", () => {
    expect(cardAdjustProblems(emptyAdjustForm(), ID).amount).toBe(
      "Enter an amount other than zero",
    );
    const take = { direction: "remove" as const, amount: paisa(1_000), reason: "Typo" };
    expect(cardAdjustBody(take, ID).amountPaisa).toBe(-1_000);
  });
});

describe("wallet", () => {
  it("tops up and pays out like the API", () => {
    const form = { ...emptyMoneyMoveForm(), amount: paisa(10_000) };
    expect(topupProblems(form, ID, CUSTOMER)).toEqual({});
    expect(topupProblems({ ...form, method: "nagad" }, ID, CUSTOMER).reference).toBe(
      "Give the transaction or approval reference",
    );
    expect(withdrawProblems(form, ID, CUSTOMER).text).toBeDefined();
    expect(withdrawBody({ ...form, text: " Closing " }, ID, CUSTOMER)).toMatchObject({
      reason: "Closing",
      reference: null,
    });
  });

  it("keeps cashback positive and room under the limit", () => {
    const cashback = {
      ...emptyWalletAdjustForm(),
      direction: "remove" as const,
      amount: paisa(500),
      reason: "Promo",
    };
    expect(walletAdjustBody(cashback, ID, CUSTOMER).amountPaisa).toBe(500);
    expect(walletAdjustProblems(cashback, ID, CUSTOMER)).toEqual({});
    expect(walletAdjustBody({ ...cashback, kind: "adjust" }, ID, CUSTOMER).amountPaisa).toBe(-500);
    expect(roomLeft(paisa(4_000), paisa(10_000))).toBe(6_000);
    expect(roomLeft(paisa(12_000), paisa(10_000))).toBe(0);
  });
});

describe("ledger rows", () => {
  it("links each row to the document behind it", () => {
    expect(refHref({ type: "stored_value", id: ID }, "card")).toBe(`/gift-cards/sales/${ID}`);
    expect(refHref({ type: "stored_value", id: ID }, "wallet")).toBe(
      `/wallets/transactions/${ID}`,
    );
    expect(refHref({ type: "sale", id: ID }, "card")).toBe(`/sales/${ID}`);
    expect(refHref({ type: "sale_void", id: ID }, "wallet")).toBe(`/sales/${ID}`);
    expect(refHref({ type: "sale_return", id: ID }, "wallet")).toBe(`/sales/returns/${ID}`);
    expect(refHref({ type: "gift_card_adjustment", id: ID }, "card")).toBeNull();
    expect(refHref(null, "card")).toBeNull();
  });

  it("numbers a printed batch for the printer", () => {
    expect(batchRows(["1234567890123456", "6543210987654321"])).toEqual([
      { serial: 1, number: "1234 5678 9012 3456", digits: "1234567890123456" },
      { serial: 2, number: "6543 2109 8765 4321", digits: "6543210987654321" },
    ]);
  });
});
