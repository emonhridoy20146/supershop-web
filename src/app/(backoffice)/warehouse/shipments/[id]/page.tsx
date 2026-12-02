import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ShipmentPage } from "@/features/warehouse/shipments";

export const metadata: Metadata = { title: "Shipment" };

export default async function Page({ params }: PageProps<"/warehouse/shipments/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["shipment.dispatch", "shipment.receive"]}>
      <ShipmentPage id={id} />
    </RequirePermission>
  );
}
