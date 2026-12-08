import { describe, expect, it } from "vitest";
import {
  emptyGuardian,
  guardianNeeded,
  guardianOf,
  guardianProblems,
  guardianText,
  isGuardianRequired,
} from "./guardian-model";

const COMPLETE = { name: "Rahima Begum", phone: "01712-345678", relationship: "mother" } as const;

describe("guardian consent (CUS-13, D-197)", () => {
  it("is needed only for a minor's yes to anything but fulfilment", () => {
    expect(guardianNeeded(true, "grant", "loyalty")).toBe(true);
    expect(guardianNeeded(true, "grant", "marketing")).toBe(true);
    expect(guardianNeeded(true, "grant", "fulfilment")).toBe(false);
    expect(guardianNeeded(true, "withdraw", "loyalty")).toBe(false);
    expect(guardianNeeded(false, "grant", "loyalty")).toBe(false);
  });

  it("names each missing or wrong field", () => {
    expect(guardianProblems(emptyGuardian())).toEqual({
      name: "Enter the guardian's name",
      phone: "Enter the guardian's mobile number",
      relationship: "Choose how they are related",
    });
    expect(guardianProblems({ ...COMPLETE, phone: "12345" })).toEqual({
      phone: "Enter a Bangladeshi mobile number, e.g. 01712-345678",
    });
    expect(guardianProblems(COMPLETE)).toEqual({});
  });

  it("builds the request with the mobile normalised", () => {
    expect(guardianOf(emptyGuardian())).toBeNull();
    expect(guardianOf(COMPLETE)).toEqual({ ...COMPLETE, phone: "01712345678" });
  });

  it("describes who gave it and spots the server's demand", () => {
    expect(guardianText({ ...COMPLETE, phone: "017•••••678" })).toBe(
      "Given by Rahima Begum (Mother, 017•••••678)",
    );
    expect(isGuardianRequired({ rule: "GUARDIAN_CONSENT_REQUIRED" })).toBe(true);
    expect(isGuardianRequired({ rule: "OTHER" })).toBe(false);
    expect(isGuardianRequired(new Error("x"))).toBe(false);
    expect(isGuardianRequired(null)).toBe(false);
  });
});
