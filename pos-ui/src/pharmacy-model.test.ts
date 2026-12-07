import type { DrugClass } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import type { CartState } from "./cart/cart";
import { checkPrescription, rxQuantities, type PosPrescription } from "./pharmacy-model";

const classes: Record<string, DrugClass | null> = {
  napa: "otc",
  amox: "prescription",
  dia: "controlled",
  rice: null,
};
const drugClassOf = (variantId: string) => classes[variantId];
const nameOf = (variantId: string) => variantId.toUpperCase();

function cartWith(
  lines: [string, number][],
  customerId: string | null = null,
): Pick<CartState, "lines"> & { customer: { id: string } | null } {
  return {
    customer: customerId ? { id: customerId } : null,
    lines: lines.map(([variantId, qtyMilli], index) => ({
      id: `l${index}`,
      variantId,
      qtyMilli,
      touchedAt: index,
    })),
  };
}

const rx: PosPrescription = {
  id: "rx1",
  patientName: "Rahim",
  prescriberName: "Dr. Karim",
  prescriberRegNo: "A-1",
  issuedOn: "2026-12-01",
  validUntil: "2026-12-31",
  customerId: "c1",
  items: [
    { variantId: "amox", name: "Amox", remainingMilli: 20_000 },
    { variantId: "dia", name: "Dia", remainingMilli: 5_000 },
  ],
};

describe("rxQuantities", () => {
  it("adds up prescription-only lines and ignores OTC and other goods", () => {
    const totals = rxQuantities(
      cartWith([
        ["napa", 10_000],
        ["amox", 7_000],
        ["rice", 5_000],
        ["amox", 3_000],
      ]),
      drugClassOf,
    );
    expect([...totals]).toEqual([["amox", 10_000]]);
  });
});

describe("checkPrescription", () => {
  const today = "2026-12-07";

  it("needs nothing for a bill without prescription-only medicines", () => {
    expect(checkPrescription(cartWith([["napa", 1000]]), null, drugClassOf, nameOf, today)).toEqual(
      { ok: true },
    );
  });

  it("asks for a prescription naming the medicines", () => {
    expect(checkPrescription(cartWith([["amox", 1000]]), null, drugClassOf, nameOf, today)).toEqual(
      { ok: false, rule: "PRESCRIPTION_REQUIRED", message: "Choose the prescription for AMOX" },
    );
  });

  it("accepts a prescription that covers the bill", () => {
    expect(
      checkPrescription(
        cartWith(
          [
            ["amox", 20_000],
            ["dia", 5_000],
          ],
          "c1",
        ),
        rx,
        drugClassOf,
        nameOf,
        today,
      ),
    ).toEqual({ ok: true });
  });

  it("refuses an expired one, another customer's, a missing item and too much", () => {
    const bill = cartWith([["amox", 1000]]);
    expect(checkPrescription(bill, rx, drugClassOf, nameOf, "2027-01-01")).toMatchObject({
      rule: "PRESCRIPTION_INVALID",
      message: "The prescription has expired",
    });
    expect(
      checkPrescription(cartWith([["amox", 1000]], "c2"), rx, drugClassOf, nameOf, today),
    ).toMatchObject({ message: "The prescription belongs to another customer" });
    expect(
      checkPrescription(
        cartWith([["amox", 1000]]),
        { ...rx, items: [] },
        drugClassOf,
        nameOf,
        today,
      ),
    ).toMatchObject({ message: "AMOX is not on the prescription" });
    expect(
      checkPrescription(cartWith([["dia", 6_000]]), rx, drugClassOf, nameOf, today),
    ).toMatchObject({ message: "The prescription has only 5 left of DIA" });
  });
});
