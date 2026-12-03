import { paisa, type GoodsReceiptLineDto, type LabelCheckDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { labelBody, labelFormOf, labelRefusalOf, labelStateOf, labelSummary } from "./label-model";

const line = {
  id: "item-1",
  lineNo: 1,
  mrpPaisa: 12_000,
  manufactureDate: null,
  expiryDate: "2027-01-31",
} as unknown as GoodsReceiptLineDto;

const check = (overrides: Partial<LabelCheckDto>): LabelCheckDto => ({
  goodsReceiptItemId: "item-1",
  lineNo: 1,
  mrpPaisa: 12_500,
  mfgDate: "2026-11-01",
  expiryDate: "2027-02-28",
  bstiNo: "BSTI-1",
  bfsaNo: null,
  note: null,
  issues: [],
  compliant: true,
  checkedAt: "2026-12-03T04:00:00.000Z",
  checkedBy: null,
  ...overrides,
});

describe("label form", () => {
  it("starts from the receipt line when the label is not checked yet", () => {
    expect(labelFormOf(line, undefined)).toEqual({
      mrpPaisa: 12_000,
      mfgDate: "",
      expiryDate: "2027-01-31",
      bstiNo: "",
      bfsaNo: "",
      note: "",
    });
  });

  it("starts from the last check when there is one", () => {
    expect(labelFormOf(line, check({})).mrpPaisa).toBe(12_500);
    expect(labelFormOf(line, check({})).bstiNo).toBe("BSTI-1");
  });

  it("sends empty fields as not printed", () => {
    expect(
      labelBody({
        mrpPaisa: paisa(9_000),
        mfgDate: "",
        expiryDate: " 2027-03-01 ",
        bstiNo: "  ",
        bfsaNo: "BFSA-7",
        note: "",
      }),
    ).toEqual({
      mrpPaisa: 9_000,
      mfgDate: null,
      expiryDate: "2027-03-01",
      bstiNo: null,
      bfsaNo: "BFSA-7",
      note: null,
    });
  });
});

describe("label state", () => {
  it("counts checked lines and lines with problems", () => {
    const lines = [{ id: "item-1" }, { id: "item-2" }, { id: "item-3" }];
    const checks = [
      check({}),
      check({ goodsReceiptItemId: "item-2", compliant: false, issues: ["expired"] }),
    ];
    expect(labelSummary(lines, checks)).toEqual({ checked: 2, withIssues: 1, total: 3 });
    expect(labelStateOf(undefined)).toBe("unchecked");
    expect(labelStateOf(checks[1])).toBe("issues");
  });

  it("reads the posting refusal", () => {
    expect(labelRefusalOf({ uncheckedLines: [2, 3] })).toEqual({
      uncheckedLines: [2, 3],
      nonCompliantLines: [],
    });
    expect(
      labelRefusalOf({ nonCompliantLines: [{ lineNo: 1, issues: ["expired", "nonsense"] }] }),
    ).toEqual({ uncheckedLines: [], nonCompliantLines: [{ lineNo: 1, issues: ["expired"] }] });
    expect(labelRefusalOf({ warnings: [] })).toBeNull();
  });
});
