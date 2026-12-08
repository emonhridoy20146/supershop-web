import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditMonthInvoices } from "@/features/credit/month-invoices";

export const metadata: Metadata = { title: "Monthly invoices" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditMonthInvoices />
    </RequirePermission>
  );
}
