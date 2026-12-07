import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrdersList } from "@/features/business-sales/orders";

export const metadata: Metadata = { title: "Sales orders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <OrdersList />
    </RequirePermission>
  );
}
