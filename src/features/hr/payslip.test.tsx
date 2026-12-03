import type { PayslipDto } from "@supershop/shared";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PayslipView } from "./payslip";

const payslip: PayslipDto = {
  id: "p1",
  runId: "r1",
  period: "2026-11",
  runStatus: "approved",
  employee: { id: "e1", code: "E00012", name: "Rina Akter", designation: "Cashier" },
  branch: { id: "b1", code: "RJ1", name: "Rajshahi" },
  workedDays: 25,
  absentDays: 1,
  overtimeMinutes: 240,
  lines: [
    { id: "1", code: "basic", label: "Basic", amountPaisa: 1_200_000 },
    { id: "2", code: "house_rent", label: "House rent", amountPaisa: 600_000 },
    { id: "3", code: "absence", label: "Absent 1 day", amountPaisa: -40_000 },
    { id: "4", code: "advance", label: "Advance recovery", amountPaisa: -50_000 },
  ],
  grossPaisa: 1_760_000,
  deductionsPaisa: 50_000,
  netPaisa: 1_710_000,
  paymentMethod: "bank",
  paidAt: null,
  paymentRef: null,
};

describe("PayslipView (HRM-07)", () => {
  it("shows the month, the days, both sides and the net", () => {
    render(<PayslipView payslip={payslip} businessName="SuperShop" />);
    const slip = screen.getByRole("article", { name: "Payslip November 2026, Rina Akter" });
    expect(within(slip).getByText("25 · 1 absent · 4h overtime")).toBeTruthy();
    const earnings = within(slip).getByRole("table", { name: "Earnings" });
    expect(within(earnings).getByText("Absent 1 day")).toBeTruthy();
    expect(earnings.textContent).toContain("৳17,600.00");
    const deductions = within(slip).getByRole("table", { name: "Deductions" });
    expect(deductions.textContent).toContain("Advance recovery");
    expect(deductions.textContent).toContain("৳500.00");
    expect(slip.textContent).toContain("৳17,100.00");
    expect(slip.textContent).toContain("Bank transfer · not paid yet");
  });
});
