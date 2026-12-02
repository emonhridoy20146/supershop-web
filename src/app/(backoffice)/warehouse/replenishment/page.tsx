import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReplenishmentList } from "@/features/warehouse/replenishment";

export const metadata: Metadata = { title: "Replenishment" };

export default function Page() {
  return (
    <RequirePermission anyOf={["replenishment.request", "replenishment.approve"]}>
      <ReplenishmentList />
    </RequirePermission>
  );
}
