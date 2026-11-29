import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchasingIndex } from "@/features/purchasing/purchasing-nav";

export const metadata: Metadata = { title: "Purchasing" };

export default function Page() {
  return (
    <RequirePermission anyOf={["po.view", "grn.view", "purchase_return.view"]}>
      <PurchasingIndex />
    </RequirePermission>
  );
}
