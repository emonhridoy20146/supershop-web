import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { MyDeliveries } from "@/features/orders/deliveries";

export const metadata: Metadata = { title: "My deliveries" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.deliver"]}>
      <MyDeliveries />
    </RequirePermission>
  );
}
