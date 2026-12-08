import { describe, expect, it } from "vitest";
import {
  branchPhoneOf,
  callLength,
  callOpen,
  cashPart,
  doorQrBody,
  doorQrWaiting,
  qrAmountProblem,
} from "./door-model";

const DUE = 9_000;
const PART = 4_000;
const CALL = 125;

describe("the door QR", () => {
  it("waits only while the QR is open", () => {
    expect(doorQrWaiting("pending")).toBe(true);
    expect(doorQrWaiting("created")).toBe(true);
    expect(doorQrWaiting("paid")).toBe(false);
    expect(doorQrWaiting(undefined)).toBe(false);
  });
  it("leaves the rest in cash", () => {
    expect(cashPart(DUE, PART)).toBe(DUE - PART);
    expect(cashPart(DUE, DUE)).toBe(0);
    expect(cashPart(DUE, 0)).toBe(DUE);
  });
  it("checks the QR amount and sends it only for a part", () => {
    expect(qrAmountProblem(null, DUE)).toBe("Enter the amount to take by QR");
    expect(qrAmountProblem(DUE + 1, DUE)).toBe("At most the cash due");
    expect(qrAmountProblem(PART, DUE)).toBeUndefined();
    expect(doorQrBody("q", DUE, DUE)).toEqual({ id: "q" });
    expect(doorQrBody("q", PART, DUE)).toEqual({ id: "q", amountPaisa: PART });
  });
});

describe("masked calls", () => {
  it("knows an open call and says its length", () => {
    expect(callOpen("ringing")).toBe(true);
    expect(callOpen("no_answer")).toBe(false);
    expect(callLength(CALL)).toBe("2:05");
    expect(callLength(null)).toBe("—");
  });
  it("reads the branch's number from the error", () => {
    expect(branchPhoneOf({ branchPhone: "01711000000" })).toBe("01711000000");
    expect(branchPhoneOf({ branchPhone: null })).toBeNull();
    expect(branchPhoneOf("x")).toBeNull();
  });
});
