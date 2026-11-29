import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AdjustmentsList } from "@/features/inventory/adjustments";

export const metadata: Metadata = { title: "Adjustments" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <AdjustmentsList />
    </RequirePermission>
  );
}
