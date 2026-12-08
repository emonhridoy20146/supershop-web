import { describe, expect, it } from "vitest";
import { fiscalLines } from "./fiscal";

describe("fiscalLines", () => {
  it("prints the approval code and device of a signed receipt", () => {
    expect(
      fiscalLines({
        status: "signed",
        approvalCode: "NBR-123",
        deviceRef: "DEV-9",
        signedAt: "2026-12-07T10:00:00.000Z",
      }),
    ).toEqual(["Fiscal code NBR-123", "Device DEV-9"]);
  });

  it("says pending until signed, and prints nothing without a device", () => {
    const queued = {
      status: "queued",
      approvalCode: null,
      deviceRef: null,
      signedAt: null,
    } as const;
    expect(fiscalLines(queued)).toEqual(["Fiscal receipt pending"]);
    expect(fiscalLines({ ...queued, status: "failed" })).toEqual(["Fiscal receipt pending"]);
    expect(fiscalLines(undefined)).toEqual([]);
    expect(fiscalLines(null)).toEqual([]);
  });
});
