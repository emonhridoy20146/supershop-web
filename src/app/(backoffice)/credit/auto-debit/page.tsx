import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditMandates } from "@/features/credit/mandates";

export const metadata: Metadata = { title: "bKash auto-debit" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditMandates />
    </RequirePermission>
  );
}
