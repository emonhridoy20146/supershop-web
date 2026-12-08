import type { ConsumerCaseDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  amountDue,
  canRecordPayment,
  caseBody,
  caseProblems,
  complainantShare,
  decisionBody,
  decisionProblems,
  editBody,
  editFormOf,
  emptyCase,
  emptyDecision,
  emptyPayment,
  emptyStep,
  isOpenCase,
  parseSections,
  paymentBody,
  paymentProblems,
  replyText,
  sectionsText,
  stepBody,
  stepProblems,
} from "./case-model";

const TODAY = "2026-12-09";
const ID = "019a0000-0000-7000-8000-000000000001";
const BRANCH = "019a0000-0000-7000-8000-000000000002";
const FINE = 5_000_000;
const QUARTER = 1_250_000;
const COMPENSATION = 200_000;

const CASE: ConsumerCaseDto = {
  id: ID,
  branch: { id: BRANCH, name: "Main branch" },
  authority: "dncrp",
  referenceNo: "DNCRP/2026/118",
  receivedOn: "2026-12-01",
  respondBy: "2026-12-10",
  complainantName: "Karim",
  complainantPhone: null,
  customer: null,
  ticket: null,
  sale: null,
  allegation: "Sold expired milk",
  sections: ["45"],
  status: "received",
  nextHearingOn: null,
  assignedTo: null,
  replyOverdue: false,
  decidedOn: null,
  decisionNote: null,
  finePaisa: null,
  complainantSharePaisa: null,
  compensationPaisa: null,
  paidOn: null,
  paymentReference: null,
  expenseId: null,
  fileIds: [],
  createdAt: "2026-12-01T05:00:00.000Z",
  updatedAt: "2026-12-01T05:00:00.000Z",
};

describe("consumer case", () => {
  it("reads the Act's sections and when the reply is due", () => {
    expect(parseSections(" 45, 44(1) ,, ")).toEqual(["45", "44(1)"]);
    expect(sectionsText(["45", "44(1)"])).toBe("s. 45, 44(1)");
    expect(sectionsText([])).toBe("None cited");
    expect(replyText(CASE)).toBe("Reply by 10 Dec 2026");
    expect(replyText({ ...CASE, replyOverdue: true })).toBe("Reply overdue (was due 10 Dec 2026)");
    expect(replyText({ ...CASE, status: "responded" })).toBeNull();
    expect(isOpenCase("hearing")).toBe(true);
    expect(isOpenCase("penalised")).toBe(false);
  });

  it("checks the new case and sends it", () => {
    expect(caseProblems(emptyCase(TODAY), TODAY)).toEqual({
      referenceNo: "Enter the case or notice number",
      complainantName: "Enter who complained",
      allegation: "Say what the complaint alleges",
    });
    const form = {
      ...emptyCase(TODAY),
      referenceNo: " DNCRP/2026/118 ",
      respondBy: "2026-12-08",
      complainantName: " Karim ",
      complainantPhone: "123",
      allegation: " Sold expired milk ",
      sections: "45, 44(1)",
    };
    expect(caseProblems(form, TODAY)).toEqual({
      respondBy: "The reply date cannot be before the notice",
      complainantPhone: "Enter a phone number of 6 to 20 characters",
    });
    expect(caseProblems({ ...form, receivedOn: "2026-12-10" }, TODAY).receivedOn).toBe(
      "It cannot be in the future",
    );
    expect(caseBody(ID, BRANCH, { ...form, respondBy: "", complainantPhone: "" })).toEqual({
      id: ID,
      branchId: BRANCH,
      authority: "dncrp",
      referenceNo: "DNCRP/2026/118",
      receivedOn: TODAY,
      respondBy: null,
      complainantName: "Karim",
      complainantPhone: null,
      customerId: null,
      ticketId: null,
      saleId: null,
      allegation: "Sold expired milk",
      sections: ["45", "44(1)"],
      assignedTo: null,
      fileIds: [],
    });
  });

  it("sends only what changed, with the version it was read at", () => {
    const form = editFormOf(CASE);
    expect(editBody(CASE, form)).toBeNull();
    expect(editBody(CASE, { ...form, respondBy: "", sections: "45, 50" })).toEqual({
      respondBy: null,
      sections: ["45", "50"],
      ifUnmodifiedSince: CASE.updatedAt,
    });
  });

  it("suggests the next step and needs a date for a hearing", () => {
    expect(emptyStep(CASE, TODAY).kind).toBe("response_submitted");
    expect(emptyStep({ ...CASE, status: "responded" }, TODAY).kind).toBe("hearing_scheduled");
    expect(emptyStep({ ...CASE, status: "hearing" }, TODAY).kind).toBe("hearing_held");
    expect(emptyStep({ ...CASE, decidedOn: TODAY }, TODAY).kind).toBe("note");
    const hearing = { ...emptyStep({ ...CASE, status: "responded" }, TODAY), note: "Set" };
    expect(stepProblems(hearing, TODAY)).toEqual({ hearingOn: "Enter the hearing date" });
    expect(stepBody(ID, { ...hearing, hearingOn: "2026-12-20" }).hearingOn).toBe("2026-12-20");
    expect(
      stepBody(ID, { ...hearing, kind: "note", hearingOn: "2026-12-20" }).hearingOn,
    ).toBeNull();
  });

  it("takes a fine with the complainant's quarter, and money only where the outcome has it", () => {
    expect(complainantShare(FINE)).toBe(QUARTER);
    const fined = { ...emptyDecision(TODAY), outcome: "penalised" as const, note: "Fined" };
    expect(decisionProblems(fined, TODAY)).toEqual({ finePaisa: "Enter the fine" });
    expect(
      decisionProblems({ ...fined, finePaisa: QUARTER, complainantSharePaisa: FINE }, TODAY),
    ).toEqual({ complainantSharePaisa: "The complainant's share is part of the fine" });
    const dismissed = {
      ...fined,
      outcome: "dismissed" as const,
      finePaisa: FINE,
      compensationPaisa: COMPENSATION,
    };
    expect(decisionBody(dismissed)).toMatchObject({
      finePaisa: null,
      complainantSharePaisa: null,
      compensationPaisa: null,
    });
    expect(
      decisionBody({ ...fined, finePaisa: FINE, compensationPaisa: COMPENSATION }),
    ).toMatchObject({ finePaisa: FINE, compensationPaisa: COMPENSATION });
  });

  it("is paid once, only when there is something to pay", () => {
    const decided = { ...CASE, decidedOn: TODAY, finePaisa: FINE, compensationPaisa: COMPENSATION };
    expect(amountDue(decided)).toBe(FINE + COMPENSATION);
    expect(canRecordPayment(decided)).toBe(true);
    expect(canRecordPayment({ ...decided, paidOn: TODAY })).toBe(false);
    expect(canRecordPayment({ ...CASE, decidedOn: TODAY })).toBe(false);
    expect(paymentProblems(emptyPayment(TODAY), TODAY)).toEqual({
      reference: "Enter the challan or receipt number",
    });
    expect(paymentBody({ ...emptyPayment(TODAY), reference: " CH-77 ", note: " " })).toEqual({
      paidOn: TODAY,
      reference: "CH-77",
      expenseId: null,
      note: null,
      fileIds: [],
    });
  });
});
