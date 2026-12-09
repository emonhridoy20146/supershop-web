import { describe, expect, it } from "vitest";
import { receiptSmsText, smsNumberProblem } from "@/features/sales/receipt-link-dialog";
import { budgetTone, partsText, templateLabel, templatePreview, templateProblem } from "./sms-text";

describe("SMS settings", () => {
  it("colours the budget by how much is used", () => {
    expect(budgetTone({ budgetPaisa: 0, usedBp: 0 })).toBe("neutral");
    expect(budgetTone({ budgetPaisa: 200_000, usedBp: 7999 })).toBe("success");
    expect(budgetTone({ budgetPaisa: 200_000, usedBp: 8000 })).toBe("warning");
    expect(budgetTone({ budgetPaisa: 200_000, usedBp: 10_000 })).toBe("destructive");
    expect(budgetTone({ budgetPaisa: 200_000, usedBp: 12_500 })).toBe("destructive");
  });

  it("reads a template with example values and counts its parts", () => {
    const preview = templatePreview("{shop}: Receipt {invoice} for {total}: {link}");
    expect(preview).toBe(
      "SuperShop: Receipt BMN-1-2627-000045 for Tk 1,250.00: https://shop.example/r/AbC123",
    );
    expect(partsText(preview)).toBe("1 SMS part");
    expect(partsText("x".repeat(161))).toBe("2 SMS parts");
    // Bangla letters use the 70-character Unicode parts.
    expect(partsText("ধন্যবাদ ".repeat(10))).toBe("2 SMS parts");
  });

  it("refuses an empty, long or unknown-placeholder template", () => {
    expect(templateProblem("receipt_link", "  ")).toBe("Write the message, or restore the default");
    expect(templateProblem("receipt_link", "x".repeat(481))).toBe("Keep it to 480 characters");
    expect(templateProblem("receipt_link", "{shop} {code}")).toBe("This message cannot use {code}");
    expect(templateProblem("otp", "{code} for {shop}, valid {minutes} min")).toBeNull();
  });

  it("names a template, or shows the key of one it does not know", () => {
    expect(templateLabel("due_reminder")).toBe("Credit due reminder");
    expect(templateLabel("something_new")).toBe("something_new");
  });
});

describe("receipt link by SMS", () => {
  it("checks the mobile number only when one is given", () => {
    expect(smsNumberProblem("")).toBeNull();
    expect(smsNumberProblem("01712-345678")).toBeNull();
    expect(smsNumberProblem("+8801712345678")).toBeNull();
    expect(smsNumberProblem("029123456")).toMatch(/Bangladeshi mobile/);
  });

  it("says whether the SMS went", () => {
    expect(receiptSmsText(undefined)).toBeNull();
    expect(receiptSmsText({ id: "a", status: "sent" })?.ok).toBe(true);
    expect(receiptSmsText({ id: "a", status: "sent" })?.text).toBe("The link was sent by SMS.");
    expect(receiptSmsText({ id: "a", status: "sent", channel: "whatsapp" })?.text).toBe(
      "The link was sent by WhatsApp.",
    );
    expect(receiptSmsText({ id: "a", status: "skipped" })?.text).toMatch(/budget is used up/);
    expect(receiptSmsText({ id: "a", status: "failed" })?.ok).toBe(false);
  });
});
