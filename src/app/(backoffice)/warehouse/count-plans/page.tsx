import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CountPlansScreen } from "@/features/warehouse/count-plans";

export const metadata: Metadata = { title: "Cycle counts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <CountPlansScreen />
    </RequirePermission>
  );
}
