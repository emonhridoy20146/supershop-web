import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PettyCashScreen } from "@/features/finance/petty-cash";

export const metadata: Metadata = { title: "Petty cash" };

export default function Page() {
  return (
    <RequirePermission anyOf={["petty_cash.manage"]}>
      <PettyCashScreen />
    </RequirePermission>
  );
}
