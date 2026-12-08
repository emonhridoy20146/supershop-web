import { paisa } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  deadlineText,
  disputable,
  disputeMax,
  emptyDispute,
  emptyImport,
  emptyResolve,
  importFields,
  importProblems,
  openDisputeBody,
  openDisputeProblems,
  resolveBody,
  resolveProblems,
  respondBody,
  respondProblems,
  withEvidence,
} from "./dispute-model";

const TODAY = "2026-12-08";
const PAID_PAISA = 150_000;
const REFUNDED_PAISA = 50_000;
const LEFT_PAISA = 100_000;
const PART_PAISA = 40_000;
const NET_PAISA = 1_234_567;
const day = (value: string) => `on ${value}`;

describe("what can be disputed", () => {
  it("is a paid payment, for what is not refunded", () => {
    expect(disputable({ status: "paid" })).toBe(true);
    expect(disputable({ status: "partially_refunded" })).toBe(true);
    expect(disputable({ status: "pending" })).toBe(false);
    expect(disputeMax({ amountPaisa: PAID_PAISA, refundedPaisa: REFUNDED_PAISA })).toBe(LEFT_PAISA);
    expect(disputeMax({ amountPaisa: PAID_PAISA, refundedPaisa: PAID_PAISA })).toBe(0);
  });
});

describe("deadlineText", () => {
  it("counts the days left or late while live", () => {
    expect(deadlineText({ status: "open", respondBy: "2026-12-11" }, TODAY, day)).toBe(
      "Answer by on 2026-12-11 · 3 days left",
    );
    expect(deadlineText({ status: "responded", respondBy: TODAY }, TODAY, day)).toBe(
      "Answer by on 2026-12-08 · today",
    );
    expect(deadlineText({ status: "open", respondBy: "2026-12-07" }, TODAY, day)).toBe(
      "Answer by on 2026-12-07 · 1 day late",
    );
    expect(deadlineText({ status: "won", respondBy: "2026-12-01" }, TODAY, day)).toBe(
      "Deadline was on 2026-12-01",
    );
  });
});

describe("recording a dispute", () => {
  const max = paisa(LEFT_PAISA);
  it("defaults to what is left, opened today, a week to answer", () => {
    expect(emptyDispute(max, TODAY)).toMatchObject({
      amountPaisa: LEFT_PAISA,
      openedOn: TODAY,
      respondBy: "2026-12-15",
    });
  });
  it("asks for the case, the reason, an amount within the payment and sensible days", () => {
    const form = {
      ...emptyDispute(max, TODAY),
      amountPaisa: paisa(LEFT_PAISA + 1),
      openedOn: "2026-12-09",
      respondBy: "2026-12-01",
    };
    expect(openDisputeProblems(form, max, TODAY)).toEqual({
      caseReference: "Enter the acquirer's case number",
      reason: "Choose what the payer says",
      amountPaisa: "At most ৳1,000.00 of this payment is left",
      openedOn: "The day cannot be in the future",
      respondBy: "The deadline cannot be before the dispute opened",
    });
  });
  it("builds a trimmed body", () => {
    const form = {
      ...emptyDispute(max, TODAY),
      caseReference: " CB-1 ",
      reason: "not_received" as const,
      amountPaisa: paisa(PART_PAISA),
    };
    expect(openDisputeProblems(form, max, TODAY)).toEqual({});
    expect(openDisputeBody(form, "d1", "i1")).toEqual({
      id: "d1",
      intentId: "i1",
      caseReference: "CB-1",
      reason: "not_received",
      amountPaisa: PART_PAISA,
      openedOn: TODAY,
      respondBy: "2026-12-15",
      note: null,
    });
  });
});

describe("answering and the outcome", () => {
  it("needs a response; evidence is added once", () => {
    expect(respondProblems({ response: " ", evidence: [] })).toEqual({
      response: "Write what you told the acquirer",
    });
    const file = { id: "f1", name: "receipt.pdf" };
    const twice = withEvidence(withEvidence([], file), file);
    expect(twice).toEqual([file]);
    expect(respondBody({ response: " Delivered ", evidence: twice })).toEqual({
      response: "Delivered",
      evidenceFileIds: ["f1"],
    });
  });
  it("asks what was lost only when lost", () => {
    const form = emptyResolve(PART_PAISA);
    expect(resolveProblems(form, PART_PAISA)).toEqual({
      outcome: "Choose won or lost",
      note: "Say what the acquirer decided",
    });
    const lost = { outcome: "lost" as const, lostPaisa: paisa(PART_PAISA + 1), note: "Upheld" };
    expect(resolveProblems(lost, PART_PAISA)).toEqual({
      lostPaisa: "At most the disputed ৳400.00",
    });
    expect(resolveBody({ ...lost, lostPaisa: paisa(PART_PAISA) })).toEqual({
      outcome: "lost",
      note: "Upheld",
      lostPaisa: PART_PAISA,
    });
    expect(resolveBody({ ...form, outcome: "won", note: "Rejected" })).toEqual({
      outcome: "won",
      note: "Rejected",
    });
  });
});

describe("the settlement file", () => {
  const options = { today: TODAY, centralAccount: true };
  it("needs a CSV or Excel file, a reference, and an account unless the central one takes it", () => {
    expect(importProblems(emptyImport(TODAY), null, options)).toEqual({
      file: "Choose the settlement file",
      reference: "Enter the settlement or batch reference",
    });
    expect(
      importProblems({ ...emptyImport(TODAY), provider: "bkash" }, "batch.pdf", options),
    ).toMatchObject({
      file: "Use the CSV or Excel (.xlsx) file the acquirer sends",
      cashAccountId: "Choose the bank account it landed in",
    });
    expect(
      importProblems({ ...emptyImport(TODAY), reference: "B1" }, "Batch.XLSX", {
        ...options,
        centralAccount: false,
      }),
    ).toEqual({ cashAccountId: "Choose the bank account it landed in" });
  });
  it("sends the net as whole paisa and leaves out what is empty", () => {
    const form = { ...emptyImport(TODAY), reference: " B1 ", netPaisa: paisa(NET_PAISA) };
    expect(importFields(form, "s1")).toEqual([
      ["id", "s1"],
      ["provider", "bangla_qr"],
      ["settledOn", TODAY],
      ["reference", "B1"],
      ["netPaisa", "1234567"],
    ]);
  });
});
