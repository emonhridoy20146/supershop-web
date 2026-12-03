import type { WithholdingRuleDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { appliesToText, defaultRules, rulesFor, withholdingPreview } from "./withholding-model";

const rule = (over: Partial<WithholdingRuleDto>): WithholdingRuleDto => ({
  id: "r",
  type: "vds",
  name: "Rule",
  rateBp: 1_500,
  higherRateBp: null,
  appliesTo: { scope: "all_suppliers" },
  thresholdPaisa: 0,
  payableAccount: { id: "a", code: "2210", name: "VDS payable" },
  validFrom: "2026-07-01",
  validTo: null,
  isActive: true,
  ...over,
});

const general = rule({ id: "g", name: "VDS on goods", rateBp: 250 });
const transport = rule({
  id: "t",
  name: "VDS on transport",
  rateBp: 1_000,
  appliesTo: { scope: "suppliers", supplierIds: ["s1"], service: "Transport" },
});
const tds = rule({
  id: "x",
  type: "tds",
  name: "TDS on supply",
  rateBp: 300,
  higherRateBp: 450,
  thresholdPaisa: 5_000_000,
});
const ended = rule({ id: "e", validTo: "2026-08-31" });
const stopped = rule({ id: "o", isActive: false });

describe("rulesFor (FIN-08)", () => {
  it("keeps rules in force for the supplier, those naming it first", () => {
    expect(
      rulesFor([general, transport, tds, ended, stopped], "s1", "2026-12-03").map((r) => r.id),
    ).toEqual(["t", "x", "g"]);
    expect(rulesFor([general, transport], "s2", "2026-12-03").map((r) => r.id)).toEqual(["g"]);
    expect(rulesFor([general], "s1", "2026-06-30")).toEqual([]);
  });
});

describe("defaultRules", () => {
  it("starts each type on the most specific rule the amount reaches", () => {
    const rules = rulesFor([general, transport, tds], "s1", "2026-12-03");
    expect(defaultRules(rules, 1_000_000)).toEqual({ vds: "t", tds: "" });
    expect(defaultRules(rules, 6_000_000)).toEqual({ vds: "t", tds: "x" });
    expect(defaultRules(rules, null)).toEqual({ vds: "", tds: "" });
  });
});

describe("withholdingPreview (FIN-08/18)", () => {
  it("withholds each rule's rate and pays the rest", () => {
    const preview = withholdingPreview([transport, tds], 6_000_000, {
      supplierHasBin: true,
      supplierHasTin: true,
      viaBank: true,
    });
    expect(preview.lines.map((line) => [line.rateBp, line.amountPaisa])).toEqual([
      [1_000, 600_000],
      [300, 180_000],
    ]);
    expect(preview.withheldPaisa).toBe(780_000);
    expect(preview.paidPaisa).toBe(5_220_000);
  });

  it("uses the higher rate without a TIN or outside a bank, and flags a rule below its threshold", () => {
    const noTin = withholdingPreview([tds], 6_000_000, {
      supplierHasBin: true,
      supplierHasTin: false,
      viaBank: true,
    });
    expect(noTin.lines[0]?.rateBp).toBe(450);
    const cash = withholdingPreview([tds], 1_000_000, {
      supplierHasBin: true,
      supplierHasTin: true,
      viaBank: false,
    });
    expect(cash.lines[0]?.rateBp).toBe(450);
    expect(cash.lines[0]?.problem).toBe("TDS on supply starts at ৳50,000.00");
  });
});

describe("appliesToText", () => {
  it("names the suppliers and the service", () => {
    const names: Record<string, string> = { s1: "Rahim Transport" };
    expect(appliesToText(general, (id) => names[id])).toBe("Every supplier");
    expect(appliesToText(transport, (id) => names[id])).toBe("Rahim Transport · Transport");
  });
});
