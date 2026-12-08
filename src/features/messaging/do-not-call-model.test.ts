import { DO_NOT_CALL_IMPORT_MAX } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import {
  addBody,
  addProblems,
  EMPTY_ADD,
  importProblem,
  importSummary,
  pastedPhones,
} from "./do-not-call-model";

const TWELVE = 12;
const THREE = 3;
const LINE_TWO = 2;

describe("do-not-call entry (NTF-06)", () => {
  it("needs a Bangladeshi mobile number", () => {
    expect(addProblems(EMPTY_ADD)).toEqual({ phone: "Enter the mobile number" });
    expect(addProblems({ ...EMPTY_ADD, phone: "02-9123456" })).toEqual({
      phone: "Enter a Bangladeshi mobile number",
    });
    expect(addProblems({ ...EMPTY_ADD, phone: "12345" })).toEqual({
      phone: "Enter a Bangladeshi mobile number",
    });
    expect(addProblems({ ...EMPTY_ADD, phone: "+880 1711-000000" })).toEqual({});
  });

  it("sends the number in its plain form and an empty reason as none", () => {
    expect(addBody("e1", { phone: "+880 1711-000000", source: "staff", reason: "  " })).toEqual({
      id: "e1",
      phone: "01711000000",
      source: "staff",
      reason: null,
    });
  });
});

describe("do-not-call import", () => {
  it("reads one number a line or separated by commas, semicolons and tabs", () => {
    expect(pastedPhones("01711000000\n01811000000, 01911000000;\t\n\n01611000000 ")).toEqual([
      "01711000000",
      "01811000000",
      "01911000000",
      "01611000000",
    ]);
    expect(pastedPhones("  \n ")).toEqual([]);
  });

  it("asks for at least one and no more than an import takes", () => {
    expect(importProblem([])).toBe("Paste at least one number");
    expect(importProblem(["01711000000"])).toBeUndefined();
    expect(importProblem(Array.from({ length: DO_NOT_CALL_IMPORT_MAX + 1 }, () => "x"))).toBe(
      "At most 5,000 numbers at a time",
    );
  });

  it("sums up what the import did", () => {
    expect(
      importSummary({
        added: TWELVE,
        alreadyListed: THREE,
        invalid: [{ line: LINE_TWO, value: "123" }],
      }),
    ).toBe("12 added · 3 already on the list · 1 not a mobile number");
    expect(importSummary({ added: 1, alreadyListed: 0, invalid: [] })).toBe("1 added");
  });
});
