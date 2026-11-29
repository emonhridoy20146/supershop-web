import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseReturnsList } from "@/features/purchasing/purchase-returns";

export const metadata: Metadata = { title: "Purchase returns" };

export default function Page() {
  return (
    <RequirePermission anyOf={["purchase_return.view"]}>
      <PurchaseReturnsList />
    </RequirePermission>
  );
}
