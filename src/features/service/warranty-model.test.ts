import type { WarrantyCheckDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  jobBody,
  jobProblems,
  moveBody,
  moveProblems,
  serialProblem,
  warrantyMoves,
  warrantyText,
} from "./warranty-model";

const ID = "019a0000-0000-7000-8000-000000000001";
const BRANCH = "019a0000-0000-7000-8000-000000000002";
const TICKET = "019a0000-0000-7000-8000-000000000003";
const CHARGE_PAISA = 50_000;

const UNIT: WarrantyCheckDto = {
  serial: { id: ID, serialNo: "FAN-0001", status: "sold" },
  variant: { id: BRANCH, sku: "FAN-56", name: "Ceiling fan 56 inch" },
  soldOn: "2026-10-01",
  sale: { id: TICKET, number: "INV-1" },
  customer: { id: TICKET, name: "Karim" },
  warrantyUntil: "2027-10-01",
  underWarranty: true,
  openJob: null,
};

const FORM = {
  fault: " Does not spin ",
  accessories: " remote ",
  chargePaisa: CHARGE_PAISA,
  expectedBy: "",
};

describe("warrantyText", () => {
  it("reads the unit's warranty", () => {
    expect(warrantyText(UNIT)).toBe("Under warranty until 1 Oct 2027");
    expect(warrantyText({ underWarranty: false, warrantyUntil: "2026-01-01" })).toBe(
      "Warranty ended on 1 Jan 2026",
    );
    expect(warrantyText({ underWarranty: false, warrantyUntil: null })).toBe(
      "No warranty recorded",
    );
  });
});

describe("warrantyMoves", () => {
  it("follows the shared transitions", () => {
    expect(warrantyMoves("received").map((move) => move.to)).toEqual([
      "sent_to_supplier",
      "repaired",
      "replaced",
      "rejected",
    ]);
    expect(warrantyMoves("repaired")).toEqual([
      { to: "returned_to_customer", label: "Hand back to the customer" },
    ]);
    expect(warrantyMoves("returned_to_customer")).toEqual([]);
  });
});

describe("serialProblem", () => {
  it("accepts the API's serial shape in any case", () => {
    expect(serialProblem(" fan-0001 ")).toBeNull();
    expect(serialProblem("")).toBe("Enter the serial number");
    expect(serialProblem("AB")).toBe("Use 3–64 letters, digits, dashes, dots or slashes");
    expect(serialProblem("-ABC")).toBe("Use 3–64 letters, digits, dashes, dots or slashes");
    expect(serialProblem("AB C")).toBe("Use 3–64 letters, digits, dashes, dots or slashes");
  });
});

describe("move form", () => {
  it("needs the new serial only when replacing", () => {
    const base = {
      to: "repaired" as const,
      note: "",
      supplier: null,
      replacementSerialNo: "",
      notifyCustomer: true,
    };
    expect(moveProblems(base)).toEqual({});
    expect(moveProblems({ ...base, to: "replaced" })).toEqual({
      replacementSerialNo: "Enter the serial number",
    });
    expect(moveBody({ ...base, to: "replaced", replacementSerialNo: " fan-0002 " })).toEqual({
      status: "replaced",
      note: null,
      supplierId: null,
      replacementSerialNo: "FAN-0002",
      notifyCustomer: true,
    });
    expect(
      moveBody({ ...base, to: "sent_to_supplier", supplier: { id: ID, label: "Walton" } }),
    ).toMatchObject({ supplierId: ID, replacementSerialNo: null });
  });
});

describe("take-in form", () => {
  it("needs a unit without an open job and a fault", () => {
    expect(jobProblems({ ...FORM, fault: "" }, null)).toEqual({
      serial: "Find the unit by its serial number",
      fault: "Describe the fault",
    });
    expect(jobProblems(FORM, { ...UNIT, openJob: { id: ID, number: "WS-1" } })).toEqual({
      serial: "This unit is already in for service (WS-1)",
    });
  });

  it("charges only out of warranty", () => {
    expect(jobBody(ID, BRANCH, UNIT, TICKET, FORM)).toEqual({
      id: ID,
      branchId: BRANCH,
      serialId: ID,
      ticketId: TICKET,
      fault: "Does not spin",
      accessories: "remote",
      chargePaisa: 0,
      expectedBy: null,
    });
    expect(jobBody(ID, BRANCH, { ...UNIT, underWarranty: false }, null, FORM).chargePaisa).toBe(
      CHARGE_PAISA,
    );
  });
});
