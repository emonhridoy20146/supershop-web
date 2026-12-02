import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LoansList } from "@/features/finance/loans";

export const metadata: Metadata = { title: "Loans" };

export default function Page() {
  return (
    <RequirePermission anyOf={["loan.view"]}>
      <LoansList />
    </RequirePermission>
  );
}
