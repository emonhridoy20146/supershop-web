import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditMonthInvoicePage } from "@/features/credit/month-invoices";

export const metadata: Metadata = { title: "Monthly invoice" };

export default async function Page({ params }: PageProps<"/credit/month-invoices/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditMonthInvoicePage id={id} />
    </RequirePermission>
  );
}
