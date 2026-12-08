import { describe, expect, it } from "vitest";
import { captureProblem } from "./receipt-capture-model";

describe("the display QR page", () => {
  it("asks for the number or address the chosen channel needs", () => {
    expect(captureProblem({ channel: "whatsapp", phone: "", email: "a@b.co" })).toContain(
      "mobile number",
    );
    expect(captureProblem({ channel: "sms", phone: "01812-345678", email: "" })).toBeNull();
    expect(captureProblem({ channel: "email", phone: "01812345678", email: "nope" })).toContain(
      "e-mail address",
    );
    expect(captureProblem({ channel: "email", phone: "", email: "rahim@mail.com" })).toBeNull();
  });
});
