import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AdjustmentNew } from "@/features/inventory/adjustment-form";

export const metadata: Metadata = { title: "New adjustment" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.adjust"]}>
      <AdjustmentNew />
    </RequirePermission>
  );
}
