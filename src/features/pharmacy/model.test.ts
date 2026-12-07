import { milliQty } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  emptyPrescriptionForm,
  prescriptionBody,
  prescriptionProblems,
  validityText,
  type PrescriptionForm,
} from "./model";

const line = (variantId: string, qty: number | null) => ({
  key: variantId,
  item: { variantId, sku: "MED1", name: "Napa 500", unitCode: "pc", allowsFraction: false },
  qty: qty === null ? null : milliQty(qty),
});

const filled: PrescriptionForm = {
  ...emptyPrescriptionForm("2026-12-07"),
  patientName: " Rahim ",
  patientAge: "42",
  prescriberName: "Dr. Karim",
  prescriberRegNo: "A-12345",
  lines: [line("v1", 10_000)],
};

describe("prescriptionProblems", () => {
  it("accepts a complete prescription", () => {
    expect(prescriptionProblems(filled, "2026-12-07", 30)).toEqual({});
  });

  it("names every missing field", () => {
    const problems = prescriptionProblems(emptyPrescriptionForm("2026-12-07"), "2026-12-07", 30);
    expect(Object.keys(problems).sort()).toEqual(
      ["lines", "patientName", "prescriberName", "prescriberRegNo"].sort(),
    );
  });

  it("refuses a future date, an old one and a bad age", () => {
    expect(
      prescriptionProblems({ ...filled, issuedOn: "2026-12-08" }, "2026-12-07", 30).issuedOn,
    ).toMatch(/future/);
    expect(
      prescriptionProblems({ ...filled, issuedOn: "2026-11-01" }, "2026-12-07", 30).issuedOn,
    ).toMatch(/30 days/);
    expect(prescriptionProblems({ ...filled, issuedOn: "2026-11-07" }, "2026-12-07", 30)).toEqual(
      {},
    );
    expect(
      prescriptionProblems({ ...filled, patientAge: "abc" }, "2026-12-07", 30).patientAge,
    ).toBe("Enter the age in years, 0 to 130");
  });

  it("asks for a quantity on every line", () => {
    const problems = prescriptionProblems(
      { ...filled, lines: [line("v1", null), line("v2", 0)] },
      "2026-12-07",
      null,
    );
    expect(problems).toEqual({ "qty-v1": "Enter a quantity", "qty-v2": "Enter a quantity" });
  });
});

describe("prescriptionBody", () => {
  it("trims text and turns blanks into null", () => {
    expect(prescriptionBody("p1", "b1", null, ["f1"], { ...filled, patientAge: "" })).toEqual({
      id: "p1",
      branchId: "b1",
      customerId: null,
      patientName: "Rahim",
      patientAge: null,
      prescriberName: "Dr. Karim",
      prescriberRegNo: "A-12345",
      issuedOn: "2026-12-07",
      fileIds: ["f1"],
      note: null,
      items: [{ variantId: "v1", qtyMilli: 10_000 }],
    });
  });
});

describe("validityText", () => {
  const format = (date: string) => date;
  it("tells valid, expired and cancelled apart", () => {
    expect(validityText("2027-01-06", "open", format, "2026-12-07")).toBe("Valid until 2027-01-06");
    expect(validityText("2026-12-01", "expired", format, "2026-12-07")).toBe("Expired 2026-12-01");
    expect(validityText("2027-01-06", "cancelled", format, "2026-12-07")).toBe("Cancelled");
  });
});
