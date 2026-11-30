import { describe, expect, it } from "vitest";
import { chainHeadline, type CounterChain } from "./invoice-chains";

const counter = (code: string, checked: number, intact: boolean): CounterChain => ({
  terminal: {
    id: code,
    code,
    name: `Counter ${code}`,
    branch: { id: "b1", code: "B01", name: "Main" },
  },
  check: {
    terminalId: code,
    checked,
    intact,
    brokenAt: intact ? null : { seq: 4, invoiceNo: `B01-${code}-2627-000004` },
  },
});

describe("chainHeadline", () => {
  it("counts every invoice when all chains hold", () => {
    expect(chainHeadline([counter("01", 1200, true), counter("02", 34, true)])).toEqual({
      ok: true,
      title: "Every invoice chain is intact: 1,234 invoices on 2 counters",
    });
  });

  it("names the counters whose chain is broken", () => {
    expect(chainHeadline([counter("01", 10, true), counter("02", 8, false)])).toEqual({
      ok: false,
      title: "Invoices were changed or removed at B01 · 02",
    });
  });
});
