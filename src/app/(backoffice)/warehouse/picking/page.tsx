import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PickingScreen } from "@/features/warehouse/picking";

export const metadata: Metadata = { title: "Picking" };

export default function Page() {
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <PickingScreen />
    </RequirePermission>
  );
}
