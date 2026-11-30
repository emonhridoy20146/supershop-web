import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PosSignals } from "@/features/shifts/signals";

export const metadata: Metadata = { title: "Counter signals" };

export default function Page() {
  return (
    <RequirePermission anyOf={["report.cashier"]}>
      <PosSignals />
    </RequirePermission>
  );
}
