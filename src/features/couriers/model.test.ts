import { paisa, type CourierBookingStatus } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  bookingActions,
  bookingBody,
  bookingProblems,
  collectedShort,
  distanceText,
  emptyBookingForm,
  emptyRemittanceForm,
  emptyRemittanceLine,
  gramsOf,
  isRemittanceException,
  parseRemittanceLines,
  remittanceBody,
  remittanceProblems,
  remittanceTotals,
  weightText,
  type RemittanceForm,
  unsafeItemsOf,
  riskCheckOf,
  riskRecordText,
  unmappedOf,
} from "./model";

const TODAY = "2026-12-07";
/** Grams. */
const ONE_KG = 1000;
const THREE_QUARTERS_KG = 750;
const TWO_KG_AND_A_BIT = 2125;
const A_TENTH_KG = 100;
const ONE_AND_A_QUARTER_KG = 1250;
const FIVE_GRAMS = 5;
const ONE_AND_A_HALF_KG = 1500;
/** Paisa. */
const COD = 125_000;
const COLLECTED_SHORT = 120_000;
const SHORT_BY = 5_000;
const CHARGE = 7_000;
const NET = 118_000;
const RETURN_FEE = 13_000;
const HALF_COD = 50_000;
const ONE_TAKA = 100;
/** Rows of the pasted sheet that cannot be read: the heading, a negative cash, a bad amount. */
const HEADING_ROW = 1;
const NEGATIVE_ROW = 5;
const BAD_ROW = 7;
const TWO_LINES = 2;
const everything = () => true;
const viewOnly = (permission: string) => permission === "courier.view";
const booking = (status: CourierBookingStatus, trackingCode: string | null = "TRK1") => ({
  status,
  trackingCode,
});

describe("parcel weight", () => {
  it("reads kilograms into whole grams without floats", () => {
    expect(gramsOf("1")).toBe(ONE_KG);
    expect(gramsOf("0.75")).toBe(THREE_QUARTERS_KG);
    expect(gramsOf(" 2.125 ")).toBe(TWO_KG_AND_A_BIT);
    expect(gramsOf("0.1")).toBe(A_TENTH_KG);
  });
  it("refuses what is not a weight", () => {
    expect(gramsOf("")).toBeNull();
    expect(gramsOf("-1")).toBeNull();
    expect(gramsOf("1.2345")).toBeNull();
    expect(gramsOf("1kg")).toBeNull();
  });
  it("shows grams back as kilograms", () => {
    expect(weightText(ONE_KG)).toBe("1 kg");
    expect(weightText(ONE_AND_A_QUARTER_KG)).toBe("1.25 kg");
    expect(weightText(FIVE_GRAMS)).toBe("0.005 kg");
  });
});

describe("distance from the shop", () => {
  const NEAR = 850.4;
  const FAR = 3249;
  it("shows metres under a kilometre and kilometres to one place above", () => {
    expect(distanceText(NEAR)).toBe("850 m");
    expect(distanceText(FAR)).toBe("3.2 km");
  });
});

describe("booking a parcel", () => {
  it("needs a courier and a weight up to 50 kg", () => {
    expect(bookingProblems(emptyBookingForm())).toEqual({ courier: "Choose the courier" });
    expect(bookingProblems({ ...emptyBookingForm("pathao"), weightKg: "0" })).toEqual({
      weightGrams: "Enter the parcel's weight in kg",
    });
    expect(bookingProblems({ ...emptyBookingForm("pathao"), weightKg: "50.001" })).toEqual({
      weightGrams: "At most 50 kg in one parcel",
    });
    expect(bookingProblems({ ...emptyBookingForm("steadfast"), weightKg: "50" })).toEqual({});
  });
  it("sends grams and trimmed instructions", () => {
    const form = {
      courier: "redx" as const,
      acceptRisk: false,
      weightKg: "1.5",
      instructions: "  Fragile  ",
    };
    expect(bookingBody(form, "b1", "o1")).toEqual({
      id: "b1",
      orderId: "o1",
      courier: "redx",
      weightGrams: ONE_AND_A_HALF_KG,
      instructions: "Fragile",
      acceptRisk: false,
    });
    expect(bookingBody({ ...form, instructions: " " }, "b1", "o1").instructions).toBeNull();
  });
});

describe("what can be done with the parcel", () => {
  it("books a packed order with no booking, or again after a failure or cancellation", () => {
    expect(bookingActions("packed", null, everything)).toEqual(["book"]);
    expect(bookingActions("packed", booking("failed", null), everything)).toEqual(["book-again"]);
    expect(bookingActions("packed", booking("cancelled"), everything)).toEqual(["book-again"]);
    expect(bookingActions("picking", null, everything)).toEqual([]);
    expect(bookingActions("packed", null, viewOnly)).toEqual([]);
  });
  it("prints, refreshes and cancels a booked parcel", () => {
    expect(bookingActions("packed", booking("booked"), everything)).toEqual([
      "label",
      "refresh",
      "cancel",
    ]);
    expect(bookingActions("packed", booking("booked"), viewOnly)).toEqual(["label", "refresh"]);
  });
  it("stops cancelling once the courier has the parcel, and refreshing once it is over", () => {
    expect(bookingActions("out_for_delivery", booking("in_transit"), everything)).toEqual([
      "label",
      "refresh",
    ]);
    expect(bookingActions("delivered", booking("delivered"), everything)).toEqual(["label"]);
  });
  it("tells when the courier collected a different amount", () => {
    expect(collectedShort({ codPaisa: COD, collectedPaisa: null })).toBeNull();
    expect(collectedShort({ codPaisa: COD, collectedPaisa: COD })).toBeNull();
    expect(collectedShort({ codPaisa: COD, collectedPaisa: COLLECTED_SHORT })).toBe(
      paisa(SHORT_BY),
    );
  });
});

const filled = (): RemittanceForm => ({
  ...emptyRemittanceForm(TODAY, "k0"),
  courier: "steadfast",
  reference: " INV-77 ",
  cashAccountId: "acc1",
  net: paisa(NET),
  lines: [
    { key: "k1", consignmentId: "SF100", cod: paisa(COD), fee: paisa(CHARGE) },
    { key: "k2", consignmentId: "SF101", cod: paisa(0), fee: null },
    emptyRemittanceLine("k3"),
  ],
});

describe("a COD remittance", () => {
  it("totals cash less charges, leaving blank lines out", () => {
    expect(remittanceTotals(filled().lines)).toEqual({
      cod: paisa(COD),
      fees: paisa(CHARGE),
      expectedNet: paisa(NET),
      counted: TWO_LINES,
    });
  });
  it("can be negative when charges are more than the cash", () => {
    const lines = [{ key: "k1", consignmentId: "R1", cod: paisa(0), fee: paisa(RETURN_FEE) }];
    expect(remittanceTotals(lines).expectedNet).toBe(paisa(-RETURN_FEE));
  });
  it("is ready when the net equals the cash less charges", () => {
    expect(remittanceProblems(filled())).toEqual({});
    expect(remittanceProblems({ ...filled(), net: paisa(1) }).net).toBe(
      "Does not equal the cash less the charges",
    );
  });
  it("asks for everything a payout needs", () => {
    expect(remittanceProblems(emptyRemittanceForm(TODAY, "k0"))).toEqual({
      courier: "Choose the courier",
      reference: "Enter the courier's payment reference",
      cashAccountId: "Choose the bank account",
      net: "Enter what the bank statement shows",
      lines: "Add the parcels the courier paid for",
    });
  });
  it("catches a parcel listed twice and a line without cash", () => {
    const form = filled();
    const problems = remittanceProblems({
      ...form,
      lines: [
        ...form.lines,
        { key: "k4", consignmentId: "sf100", cod: paisa(1), fee: null },
        { key: "k5", consignmentId: "SF102", cod: null, fee: paisa(ONE_TAKA) },
      ],
    });
    expect(problems["line.k4.consignmentId"]).toBe("Listed twice");
    expect(problems["line.k5.cod"]).toBe("Enter the cash (0 if none)");
    expect(problems.lines).toBe("Some lines need fixing");
  });
  it("sends trimmed text and paisa", () => {
    expect(remittanceBody(filled(), "r1")).toEqual({
      id: "r1",
      courier: "steadfast",
      paidOn: TODAY,
      reference: "INV-77",
      cashAccountId: "acc1",
      netPaisa: NET,
      lines: [
        { consignmentId: "SF100", codPaisa: COD, feePaisa: CHARGE },
        { consignmentId: "SF101", codPaisa: 0, feePaisa: 0 },
      ],
      note: null,
    });
  });
});

describe("pasting the courier's sheet", () => {
  it("reads tab, semicolon and comma rows and reports the heading and bad rows", () => {
    const text = [
      "Consignment\tCOD\tCharge",
      "SF100\t1250.00\t70",
      "SF101;0;130",
      "SF102,500",
      "SF103\t-10\t0",
      "",
      "SF104\tabc",
    ].join("\r\n");
    expect(parseRemittanceLines(text)).toEqual({
      lines: [
        { consignmentId: "SF100", cod: paisa(COD), fee: paisa(CHARGE) },
        { consignmentId: "SF101", cod: paisa(0), fee: paisa(RETURN_FEE) },
        { consignmentId: "SF102", cod: paisa(HALF_COD), fee: null },
      ],
      skipped: [HEADING_ROW, NEGATIVE_ROW, BAD_ROW],
    });
  });
});

describe("lines to check", () => {
  it("is every line that did not match", () => {
    expect(isRemittanceException("matched")).toBe(false);
    expect(isRemittanceException("not_delivered")).toBe(true);
    expect(isRemittanceException("duplicate")).toBe(true);
  });
});

describe("courier-unsafe items (CAT-23)", () => {
  it("reads the refused items and their reasons", () => {
    expect(
      unsafeItemsOf({
        rule: "COURIER_UNSAFE_ITEMS",
        items: [
          { product: "Mustard oil 1 L", reasons: ["liquid", "glass"] },
          { product: "Ice cream", reasons: ["frozen", "unknown"] },
          { reasons: ["liquid"] },
        ],
      }),
    ).toEqual([
      { product: "Mustard oil 1 L", reasons: ["liquid", "glass"] },
      { product: "Ice cream", reasons: ["frozen"] },
    ]);
  });

  it("reads nothing from other errors", () => {
    expect(unsafeItemsOf(null)).toEqual([]);
    expect(unsafeItemsOf({ rule: "OTHER" })).toEqual([]);
    expect(unsafeItemsOf({ items: "x" })).toEqual([]);
  });
});

describe("the customer's phone record and unmapped places (INT-13, INT-14)", () => {
  const PARCELS = 10;
  const DELIVERED = 2;
  const SUCCESS_BP = 2000;
  const CHECK = {
    id: "r1",
    provider: "ecourier",
    phone: "017••••5678",
    level: "high",
    parcels: PARCELS,
    delivered: DELIVERED,
    returned: PARCELS - DELIVERED,
    successBp: SUCCESS_BP,
    note: null,
    checkedAt: "2026-12-08T10:00:00.000Z",
    cached: false,
  };
  it("says the record in words", () => {
    expect(riskRecordText(CHECK)).toBe("2 of 10 parcels delivered (20%)");
    expect(riskRecordText({ parcels: 0, delivered: 0, successBp: null })).toBe(
      "No parcels on record",
    );
  });
  it("reads the check a refused booking carries", () => {
    expect(riskCheckOf({ rule: "COURIER_RISK_HIGH", riskCheck: CHECK })).toEqual(CHECK);
    expect(riskCheckOf({ riskCheck: { ...CHECK, level: "awful" } })).toBeNull();
    expect(riskCheckOf(null)).toBeNull();
  });
  it("reads the place a booking could not map", () => {
    expect(
      unmappedOf({ missing: ["zone", "area", "x"], district: "Dhaka", upazila: "", area: null }),
    ).toEqual({ missing: ["zone", "area"], district: "Dhaka", upazila: null, area: null });
    expect(unmappedOf({ items: [] })).toBeNull();
  });
  it("fills the upazila and area from the map reading when the customer typed none", () => {
    const details = { missing: ["zone"], district: "Dhaka", upazila: null, area: "Road 3" };
    expect(unmappedOf(details, { upazila: "Mirpur", area: "Mirpur 10" })).toEqual({
      missing: ["zone"],
      district: "Dhaka",
      upazila: "Mirpur",
      area: "Road 3",
    });
  });
});
