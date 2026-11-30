import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CashPosition } from "@/features/cash/position";

export const metadata: Metadata = { title: "Cash position" };

export default function Page() {
  return (
    <RequirePermission anyOf={["cash_account.view"]}>
      <CashPosition />
    </RequirePermission>
  );
}
