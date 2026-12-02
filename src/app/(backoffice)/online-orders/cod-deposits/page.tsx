import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CodDeposits } from "@/features/orders/cod-deposits";

export const metadata: Metadata = { title: "Riders' hand-ins" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.manage", "report.cashier"]}>
      <CodDeposits />
    </RequirePermission>
  );
}
