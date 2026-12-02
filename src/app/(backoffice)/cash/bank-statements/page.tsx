import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BankStatementsList } from "@/features/finance/bank-statements";

export const metadata: Metadata = { title: "Bank statements" };

export default function Page() {
  return (
    <RequirePermission anyOf={["bank_rec.manage"]}>
      <BankStatementsList />
    </RequirePermission>
  );
}
