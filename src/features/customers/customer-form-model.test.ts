import { describe, expect, it } from "vitest";
import { asksGuardian } from "./customer-form-model";

const TODAY = "2026-12-08";
const CHILD = "2012-05-01";
const ADULT = "1990-01-01";
const OFF = { marketing: false, loyalty: false };
const LOYAL = { marketing: false, loyalty: true };

describe("guardian on the customer form (CUS-13)", () => {
  it("asks when a tick is turned on for someone under 18", () => {
    expect(
      asksGuardian({ birthDate: CHILD, today: TODAY, serverAsks: false, before: OFF, now: LOYAL }),
    ).toBe(true);
    expect(
      asksGuardian({
        birthDate: CHILD,
        today: TODAY,
        serverAsks: false,
        before: OFF,
        now: { marketing: true, loyalty: false },
      }),
    ).toBe(true);
  });

  it("does not ask for an adult, an unknown age, a tick already on, or turning off", () => {
    expect(
      asksGuardian({ birthDate: ADULT, today: TODAY, serverAsks: false, before: OFF, now: LOYAL }),
    ).toBe(false);
    expect(
      asksGuardian({ birthDate: "", today: TODAY, serverAsks: false, before: OFF, now: LOYAL }),
    ).toBe(false);
    expect(
      asksGuardian({
        birthDate: CHILD,
        today: TODAY,
        serverAsks: false,
        before: LOYAL,
        now: LOYAL,
      }),
    ).toBe(false);
    expect(
      asksGuardian({ birthDate: CHILD, today: TODAY, serverAsks: true, before: LOYAL, now: OFF }),
    ).toBe(false);
  });

  it("asks an older customer once the server says the shop's guardian age covers them", () => {
    expect(
      asksGuardian({ birthDate: ADULT, today: TODAY, serverAsks: true, before: OFF, now: LOYAL }),
    ).toBe(true);
  });
});
