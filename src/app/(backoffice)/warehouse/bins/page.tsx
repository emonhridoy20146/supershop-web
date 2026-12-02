import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BinsScreen } from "@/features/warehouse/bins";

export const metadata: Metadata = { title: "Bins" };

export default function Page() {
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <BinsScreen />
    </RequirePermission>
  );
}
