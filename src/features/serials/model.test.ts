import { describe, expect, it } from "vitest";
import { parseSerials, repeatedSerial, serialCountProblem } from "./model";

describe("serial entry (WMS-11, CAT-15)", () => {
  it("reads scanned serials one per line or separated by commas", () => {
    expect(parseSerials("imei-1\n IMEI-2,imei-3;  \n")).toEqual(["IMEI-1", "IMEI-2", "IMEI-3"]);
    expect(parseSerials("   ")).toEqual([]);
  });

  it("finds a serial scanned twice", () => {
    expect(repeatedSerial(["A1", "B2", "A1"])).toBe("A1");
    expect(repeatedSerial(["A1", "B2"])).toBeNull();
  });

  it("says how many serials are still missing or too many", () => {
    expect(serialCountProblem(["A1"], 3)).toBe("2 more to scan");
    expect(serialCountProblem(["A1", "B2", "C3", "D4"], 3)).toBe("1 too many");
    expect(serialCountProblem(["A1", "A1"], 2)).toBe("A1 is listed twice");
    expect(serialCountProblem(["A1", "B2"], 2)).toBeNull();
  });
});
