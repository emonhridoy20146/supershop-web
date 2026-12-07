import type { FileDto } from "@supershop/shared";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  codeAttemptsLeft,
  emptyProof,
  needsDoorProof,
  proofBody,
  proofProblem,
  proofRequired,
  seenAgo,
} from "./proof";

const PHOTO = { id: "01a250ba-0a75-710c-a09f-3bfe9d263d3e" } as FileDto;
const SAT_LAT = 24.8465;
const SAT_LNG = 89.3773;
const PIN = { lat: SAT_LAT, lng: SAT_LNG };
const UNPROCESSABLE = 422;
const ATTEMPTS_LEFT = 3;
const MINUTES_AGO = 4;
const HOURS_AGO = 2;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const NOW = new Date("2026-12-07T10:00:00Z");
const before = (minutes: number) => new Date(NOW.getTime() - minutes * MS_PER_MINUTE).toISOString();
const ruleError = (rule: string, details: Record<string, unknown> = {}) =>
  new ApiError(UNPROCESSABLE, "BUSINESS_RULE", "Refused", { rule, ...details }, null);

describe("proof of delivery", () => {
  it("is asked only for our own home deliveries", () => {
    expect(needsDoorProof({ fulfilment: "delivery" })).toBe(true);
    expect(needsDoorProof({ fulfilment: "pickup" })).toBe(false);
    expect(needsDoorProof({ fulfilment: "courier" })).toBe(false);
  });
  it("checks the code's shape, and lets it be left empty", () => {
    expect(proofProblem(emptyProof)).toBeNull();
    expect(proofProblem({ ...emptyProof, otp: " 4821 " })).toBeNull();
    expect(proofProblem({ ...emptyProof, otp: "48a1" })).toBe("The code is 4 to 6 digits");
  });
  it("sends the code before a photo, with the pin when there is one", () => {
    expect(proofBody(emptyProof)).toEqual({});
    expect(proofBody({ otp: "4821", photo: PHOTO, location: PIN })).toEqual({
      otp: "4821",
      location: PIN,
    });
    expect(proofBody({ ...emptyProof, photo: PHOTO })).toEqual({ proofFileId: PHOTO.id });
  });
  it("reads the tries left and the missing proof from the API's refusal", () => {
    expect(
      codeAttemptsLeft(ruleError("DELIVERY_CODE_INVALID", { attemptsLeft: ATTEMPTS_LEFT })),
    ).toBe(ATTEMPTS_LEFT);
    expect(codeAttemptsLeft(ruleError("COD_MISMATCH"))).toBeNull();
    expect(proofRequired(ruleError("DELIVERY_PROOF_REQUIRED"))).toBe(true);
    expect(proofRequired(new Error("offline"))).toBe(false);
  });
  it("says how fresh the rider's position is", () => {
    expect(seenAgo(before(0), NOW)).toBe("just now");
    expect(seenAgo(before(MINUTES_AGO), NOW)).toBe(`${MINUTES_AGO} min ago`);
    expect(seenAgo(before(HOURS_AGO * MINUTES_PER_HOUR), NOW)).toBe(`${HOURS_AGO} h ago`);
  });
});
