import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderNew } from "@/features/business-sales/orders";

export const metadata: Metadata = { title: "New sales order" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sales_order.manage"]}>
      <OrderNew />
    </RequirePermission>
  );
}
