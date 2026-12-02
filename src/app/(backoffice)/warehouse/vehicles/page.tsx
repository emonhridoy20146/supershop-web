import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VehiclesScreen } from "@/features/warehouse/vehicles";

export const metadata: Metadata = { title: "Vehicles" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vehicle.manage", "shipment.dispatch"]}>
      <VehiclesScreen />
    </RequirePermission>
  );
}
