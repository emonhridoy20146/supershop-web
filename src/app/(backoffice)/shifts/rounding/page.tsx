import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RoundingLedger } from "@/features/shifts/rounding-ledger";

export const metadata: Metadata = { title: "Rounding and change kept" };

export default function Page() {
  return (
    <RequirePermission anyOf={["report.cashier"]}>
      <RoundingLedger />
    </RequirePermission>
  );
}
