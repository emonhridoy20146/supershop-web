import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DeliveryZones } from "@/features/orders/delivery-setup";

export const metadata: Metadata = { title: "Delivery zones" };

export default function Page() {
  return (
    <RequirePermission anyOf={["delivery_zone.manage", "order.view"]}>
      <DeliveryZones />
    </RequirePermission>
  );
}
