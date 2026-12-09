import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderNew } from "@/features/purchasing/purchase-order-form";

export const metadata: Metadata = { title: "New purchase order" };

export default function Page() {
  return (
    <RequirePermission anyOf={["po.create"]}>
      <PurchaseOrderNew />
    </RequirePermission>
  );
}
