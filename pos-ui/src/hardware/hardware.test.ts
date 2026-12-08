import { paisa, type ReceiptDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  columnsFor,
  drawerKickBytes,
  ESCPOS,
  receiptToEscPos,
  toPrinterText,
  twoColumns,
  wrap,
} from "./escpos";
import { parseScaleReading } from "./scale";

describe("parseScaleReading", () => {
  it("reads continuous-mode lines with their stability", () => {
    expect(parseScaleReading("ST,GS,+  1.250kg")).toEqual({ qtyMilli: 1250, stable: true });
    expect(parseScaleReading("US,GS,+  1.255kg")).toEqual({ qtyMilli: 1255, stable: false });
    expect(parseScaleReading("ST,NT,+000.875 kg\r")).toEqual({ qtyMilli: 875, stable: true });
  });

  it("reads plain kg and gram lines", () => {
    expect(parseScaleReading("W: 2.5")).toEqual({ qtyMilli: 2500, stable: true });
    expect(parseScaleReading("1250 g")).toEqual({ qtyMilli: 1250, stable: true });
  });

  it("refuses overload, negative, zero and noise", () => {
    expect(parseScaleReading("OL")).toBeNull();
    expect(parseScaleReading("ST,GS,-  0.120kg")).toBeNull();
    expect(parseScaleReading("ST,GS,+  0.000kg")).toBeNull();
    expect(parseScaleReading("hello")).toBeNull();
  });
});

describe("ESC/POS text", () => {
  it("prints only ASCII and the taka as Tk", () => {
    expect(toPrinterText("৳420 · চাল")).toBe("Tk 420 - ???");
  });

  it("lays out label and value on one line, or wraps", () => {
    expect(twoColumns("Total", "840.00", 16)).toEqual(["Total     840.00"]);
    expect(twoColumns("A very long item name", "1.00", 16)).toEqual([
      "A very long item",
      "name",
      "            1.00",
    ]);
    expect(wrap("one two three", 7)).toEqual(["one two", "three"]);
    expect(columnsFor(58)).toBe(32);
  });
});

describe("receiptToEscPos", () => {
  const receipt = {
    kind: "receipt",
    mushak: null,
    layout: {
      headerText: "",
      footerText: "Thank you",
      paperWidthMm: 58,
      showSavings: true,
      showPoints: true,
      showCashier: true,
      showBarcode: true,
      showReceiptLinkQr: false,
    },
    business: { name: "SuperShop", address: null, phone: null, tradeLicenceNo: null },
    branch: { code: "B1", name: "Main", address: null, phone: null },
    invoiceNo: "B1-01-2627-000001",
    soldAt: "2026-11-30T04:00:00Z",
    businessDate: "2026-11-30",
    terminalCode: "01",
    cashierName: "Rina",
    customer: null,
    lines: [
      {
        lineNo: 1,
        sku: "P1",
        name: "Rice",
        qtyMilli: 2000,
        unitPricePaisa: 42000,
        mrpPaisa: null,
        discountPaisa: 0,
        netPaisa: 84000,
        vatRateBp: 0,
        vatPaisa: 0,
        isReward: false,
      },
    ],
    charges: [],
    totals: {
      subtotalPaisa: 84000,
      lineDiscountPaisa: 0,
      billDiscountPaisa: 0,
      discountPaisa: 0,
      chargesPaisa: 0,
      netPaisa: 84000,
      vatPaisa: 0,
      roundingPaisa: 0,
      totalPaisa: paisa(84000),
      paidPaisa: 100000,
      changePaisa: 16000,
      creditPaisa: 0,
    },
    vatBreakdown: [],
    payments: [{ method: "cash", amountPaisa: 100000, reference: null }],
    savingsPaisa: 0,
    points: null,
    status: "completed",
    duplicate: false,
    printCount: 0,
    barcode: "B1-01-2627-000001",
  } as unknown as ReceiptDto;

  it("starts with init, prints the lines and change, and ends with a cut", () => {
    const bytes = receiptToEscPos(receipt, { openDrawer: true });
    const text = String.fromCharCode(...bytes);
    expect([...bytes.slice(0, 2)]).toEqual([...ESCPOS.init]);
    expect([...bytes.slice(2, 7)]).toEqual([...ESCPOS.drawerKick]);
    expect(text).toContain("1. Rice");
    expect(text).toContain("2 x 420.00");
    expect(text).toContain("Change");
    expect(text).toContain("160.00");
    expect([...bytes.slice(-ESCPOS.cut.length)]).toEqual([...ESCPOS.cut]);
    expect(
      text.split("\n").every((line) => line.replace(/[\x00-\x1f]/g, "").length <= 32 + 20),
    ).toBe(true);
  });

  it("prints the buyer block of a large tax invoice (POS-32)", () => {
    const text = String.fromCharCode(
      ...receiptToEscPos({
        ...receipt,
        buyer: { name: "Rahim Traders", address: "Station Road, Gaibandha", bin: "000123456" },
      } as ReceiptDto),
    );
    expect(text).toContain("Buyer");
    expect(text).toContain("Rahim Traders");
    expect(text).toContain("BIN 000123456");
    expect(String.fromCharCode(...receiptToEscPos(receipt))).not.toContain("Buyer");
  });

  it("prints the fiscal approval code when the branch has a fiscal device (VAT-18)", () => {
    const text = String.fromCharCode(
      ...receiptToEscPos({
        ...receipt,
        fiscal: {
          status: "signed",
          approvalCode: "NBR-7781",
          deviceRef: "EFD-01",
          signedAt: "2026-12-08T04:00:00.000Z",
        },
      } as ReceiptDto),
    );
    expect(text).toContain("Fiscal code NBR-7781");
    expect(text).toContain("Device EFD-01");
    expect(String.fromCharCode(...receiptToEscPos(receipt))).not.toContain("Fiscal");
  });

  it("kicks the drawer on its own", () => {
    expect([...drawerKickBytes()]).toEqual([...ESCPOS.init, ...ESCPOS.drawerKick]);
  });
});
