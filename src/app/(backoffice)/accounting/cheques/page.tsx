import type { Metadata } from "next";
import { ChequeRegister } from "@/features/accounting/cheques";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Cheque register" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cash_account.view"]}>
      <ChequeRegister />
    </RequirePermission>
  );
}
