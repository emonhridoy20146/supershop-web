import {
  formatBDT,
  formatQty,
  formatPercentBp,
  lineAmount,
  milliQty,
  paisa,
  PAYMENT_METHOD_LABELS,
  type ReceiptDto,
} from "@supershop/shared";
import { fiscalLines } from "../fiscal";

/**
 * ESC/POS for thermal receipt printers (POS-08, POS-17, POS-29): the receipt as the printer's
 * own commands, sent over Web Serial by the web POS or a serial port by the desktop. Font A
 * fits 32 columns on 58 mm paper and 48 on 80 mm. The printers' code pages have no Bangla, so
 * text is printed in ASCII (৳ as "Tk", other letters they cannot print as "?").
 */

const ESC = 0x1b;
const GS = 0x1d;

export const ESCPOS = {
  init: [ESC, 0x40],
  alignLeft: [ESC, 0x61, 0],
  alignCenter: [ESC, 0x61, 1],
  boldOn: [ESC, 0x45, 1],
  boldOff: [ESC, 0x45, 0],
  doubleOn: [GS, 0x21, 0x11],
  doubleOff: [GS, 0x21, 0x00],
  /** Feed three lines and cut, leaving a little paper (partial cut). */
  cut: [ESC, 0x64, 3, GS, 0x56, 0x01],
  /** Pulse drawer pin 2: on 50 ms, off 500 ms. */
  drawerKick: [ESC, 0x70, 0, 25, 250],
} as const;

/** Columns per line for Font A. */
export function columnsFor(widthMm: 58 | 80): number {
  return widthMm === 58 ? 32 : 48;
}

/** Printable ASCII only: ৳ → "Tk", typographic marks to plain ones, everything else "?". */
export function toPrinterText(text: string): string {
  return text
    .replace(/৳/g, "Tk ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/×/g, "x")
    .replace(/·/g, "-")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

const money = (value: number) => formatBDT(paisa(value), { symbol: false });

/** "label ......... value" on one line; a long label wraps above the value. */
export function twoColumns(label: string, value: string, columns: number): string[] {
  const left = toPrinterText(label);
  const right = toPrinterText(value);
  if (left.length + right.length + 1 <= columns) {
    return [left + " ".repeat(columns - left.length - right.length) + right];
  }
  return [...wrap(left, columns), " ".repeat(Math.max(0, columns - right.length)) + right];
}

export function wrap(text: string, columns: number): string[] {
  const lines: string[] = [];
  for (const paragraph of toPrinterText(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (word.length > columns) {
        if (line) lines.push(line);
        for (let at = 0; at < word.length; at += columns) lines.push(word.slice(at, at + columns));
        line = "";
      } else if (line === "") line = word;
      else if (line.length + 1 + word.length <= columns) line = `${line} ${word}`;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

class Writer {
  readonly bytes: number[] = [];
  raw(command: readonly number[]) {
    this.bytes.push(...command);
    return this;
  }
  text(text: string) {
    for (const char of toPrinterText(text)) this.bytes.push(char.charCodeAt(0));
    return this;
  }
  line(text = "") {
    return this.text(text).raw([0x0a]);
  }
  lines(lines: readonly string[]) {
    for (const line of lines) this.line(line);
    return this;
  }
}

/** CODE128 of the invoice number (code set B), under the text (GS k 73). */
function barcode(writer: Writer, data: string) {
  const content = [0x7b, 0x42, ...[...toPrinterText(data)].map((char) => char.charCodeAt(0))];
  writer
    .raw([GS, 0x68, 60]) // height in dots
    .raw([GS, 0x77, 2]) // module width
    .raw([GS, 0x48, 2]) // human-readable text below
    .raw([GS, 0x6b, 73, content.length, ...content])
    .line();
}

/** The printer's own QR code (GS ( k), model 2, error correction M, module size 5. */
function qrCode(writer: Writer, data: string) {
  const bytes = [...toPrinterText(data)].map((char) => char.charCodeAt(0));
  const length = bytes.length + 3;
  writer
    .raw([GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0x00])
    .raw([GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, 5])
    .raw([GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31])
    .raw([GS, 0x28, 0x6b, length & 0xff, length >> 8, 0x31, 0x50, 0x30, ...bytes])
    .raw([GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30])
    .line();
}

/** The whole receipt (the layout of `ReceiptDto`, honouring the branch's receipt settings). */
export function receiptToEscPos(
  receipt: ReceiptDto,
  options: { readonly linkUrl?: string | null; readonly openDrawer?: boolean } = {},
): Uint8Array {
  const layout = receipt.layout;
  const columns = columnsFor(layout?.paperWidthMm === 58 ? 58 : 80);
  const rule = "-".repeat(columns);
  const w = new Writer().raw(ESCPOS.init);
  if (options.openDrawer) w.raw(ESCPOS.drawerKick);
  w.raw(ESCPOS.alignCenter);
  if (receipt.status === "voided")
    w.raw(ESCPOS.boldOn).line("VOID - NOT A SALE").raw(ESCPOS.boldOff);
  else if (receipt.duplicate)
    w.raw(ESCPOS.boldOn).line(`DUPLICATE (copy ${receipt.printCount})`).raw(ESCPOS.boldOff);
  w.raw(ESCPOS.boldOn)
    .raw(ESCPOS.doubleOn)
    .lines(wrap(receipt.mushak?.registeredName ?? receipt.business.name, columns / 2));
  w.raw(ESCPOS.doubleOff).raw(ESCPOS.boldOff).lines(wrap(receipt.branch.name, columns));
  const address =
    receipt.mushak?.registeredAddress ?? receipt.branch.address ?? receipt.business.address;
  if (address) w.lines(wrap(address, columns));
  const phone = receipt.branch.phone ?? receipt.business.phone;
  if (phone) w.line(`Phone ${phone}`);
  if (layout?.headerText) w.lines(wrap(layout.headerText, columns));
  if (receipt.mushak) {
    w.line(`BIN ${receipt.mushak.bin ?? "-"}`)
      .raw(ESCPOS.boldOn)
      .line(`TAX INVOICE - ${receipt.mushak.form}`)
      .raw(ESCPOS.boldOff);
  } else w.raw(ESCPOS.boldOn).line("CASH MEMO").raw(ESCPOS.boldOff);
  w.raw(ESCPOS.alignLeft).line(rule);
  w.lines(twoColumns("Invoice", receipt.invoiceNo, columns));
  w.lines(
    twoColumns(
      "Date",
      new Date(receipt.soldAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" }),
      columns,
    ),
  );
  const cashier =
    receipt.cashierName && (layout?.showCashier ?? true) ? ` - ${receipt.cashierName}` : "";
  w.lines(twoColumns("Counter", `${receipt.terminalCode}${cashier}`, columns));
  if (receipt.customer) w.lines(twoColumns("Customer", receipt.customer.name, columns));
  if (receipt.buyer) {
    // POS-32: the Mushak-6.3 buyer block of a large tax invoice.
    w.raw(ESCPOS.boldOn).line("Buyer").raw(ESCPOS.boldOff);
    w.lines(wrap(receipt.buyer.name, columns)).lines(wrap(receipt.buyer.address, columns));
    w.line(`BIN ${receipt.buyer.bin ?? "-"}`);
  }
  w.line(rule);
  for (const line of receipt.lines) {
    w.lines(wrap(`${line.lineNo}. ${line.name}`, columns));
    const gross = lineAmount(paisa(line.unitPricePaisa), milliQty(line.qtyMilli));
    w.lines(
      twoColumns(
        `   ${formatQty(milliQty(line.qtyMilli))} x ${money(line.unitPricePaisa)}`,
        money(gross),
        columns,
      ),
    );
    if (line.isReward)
      w.lines(
        twoColumns("   Free with the offer (100% off)", `-${money(line.discountPaisa)}`, columns),
      );
    else if (line.discountPaisa > 0)
      w.lines(twoColumns("   Discount", `-${money(line.discountPaisa)}`, columns));
    if (line.mrpPaisa !== null && line.mrpPaisa > line.unitPricePaisa)
      w.line(`   MRP ${money(line.mrpPaisa)}`);
    if (line.vatExempt) w.line("   VAT exempt");
    else if (receipt.mushak && line.vatRateBp > 0)
      w.line(`   VAT ${formatPercentBp(line.vatRateBp)}% incl. ${money(line.vatPaisa)}`);
  }
  for (const charge of receipt.charges)
    w.lines(twoColumns(charge.name, money(charge.amountPaisa), columns));
  const totals = receipt.totals;
  w.line(rule).lines(twoColumns("Subtotal", money(totals.subtotalPaisa), columns));
  if (totals.discountPaisa > 0)
    w.lines(twoColumns("Discount", `-${money(totals.discountPaisa)}`, columns));
  if (totals.roundingPaisa !== 0)
    w.lines(twoColumns("Rounding", money(totals.roundingPaisa), columns));
  w.raw(ESCPOS.boldOn)
    .raw(ESCPOS.doubleOn)
    .lines(twoColumns("TOTAL", money(totals.totalPaisa), columns / 2));
  w.raw(ESCPOS.doubleOff).raw(ESCPOS.boldOff);
  if (receipt.mushak) {
    for (const rate of receipt.vatBreakdown)
      w.lines(
        twoColumns(
          `VAT ${formatPercentBp(rate.vatRateBp)}% on ${money(rate.netPaisa)}`,
          money(rate.vatPaisa),
          columns,
        ),
      );
  }
  w.line(rule);
  for (const payment of receipt.payments) {
    // POS-34: a card shows its masked number; other payments the end of their reference.
    const reference = payment.cardLast4
      ? ` •••• ${payment.cardLast4}`
      : payment.reference
        ? ` ${payment.reference}`
        : "";
    w.lines(
      twoColumns(
        `${PAYMENT_METHOD_LABELS[payment.method]}${reference}`,
        money(payment.amountPaisa),
        columns,
      ),
    );
  }
  if (totals.changePaisa > 0) w.lines(twoColumns("Change", money(totals.changePaisa), columns));
  if (totals.creditPaisa > 0)
    w.lines(twoColumns("On credit (baki)", money(totals.creditPaisa), columns));
  w.raw(ESCPOS.alignCenter);
  if ((layout?.showSavings ?? true) && receipt.savingsPaisa > 0)
    w.line(`You saved Tk ${money(receipt.savingsPaisa)}`);
  if ((layout?.showPoints ?? true) && receipt.points)
    w.line(
      `Points earned ${receipt.points.earned}${receipt.points.redeemed > 0 ? ` - used ${receipt.points.redeemed}` : ""}`,
    );
  const fiscal = fiscalLines(receipt.fiscal);
  if (fiscal.length > 0) w.lines(fiscal.flatMap((line) => wrap(line, columns)));
  if (layout?.showBarcode ?? true) barcode(w, receipt.barcode);
  if (options.linkUrl && layout?.showReceiptLinkQr) {
    qrCode(w, options.linkUrl);
    w.line("Scan to keep this receipt on your phone");
  }
  w.lines(
    wrap(layout ? layout.footerText : "Thank you. Please keep this receipt for returns.", columns),
  );
  w.raw(ESCPOS.cut);
  return Uint8Array.from(w.bytes);
}

/** Only the drawer kick (cash in/out, no sale). */
export function drawerKickBytes(): Uint8Array {
  return Uint8Array.from([...ESCPOS.init, ...ESCPOS.drawerKick]);
}
