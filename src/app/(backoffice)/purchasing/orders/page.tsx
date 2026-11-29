import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseOrdersList } from "@/features/purchasing/purchase-orders";

export const metadata: Metadata = { title: "Purchase orders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["po.view"]}>
      <PurchaseOrdersList />
    </RequirePermission>
  );
}
