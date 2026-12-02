import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DeliverySlots } from "@/features/orders/delivery-setup";

export const metadata: Metadata = { title: "Delivery times" };

export default function Page() {
  return (
    <RequirePermission anyOf={["delivery_zone.manage", "order.view"]}>
      <DeliverySlots />
    </RequirePermission>
  );
}
