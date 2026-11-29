import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LocationsManager } from "@/features/inventory/locations";

export const metadata: Metadata = { title: "Locations" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <LocationsManager />
    </RequirePermission>
  );
}
