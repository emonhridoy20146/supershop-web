import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShipmentsScreen } from "@/features/warehouse/shipments";

export const metadata: Metadata = { title: "Shipments" };

export default function Page() {
  return (
    <RequirePermission anyOf={["shipment.dispatch", "shipment.receive"]}>
      <ShipmentsScreen />
    </RequirePermission>
  );
}
