import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReplenishmentNew } from "@/features/warehouse/replenishment";

export const metadata: Metadata = { title: "New replenishment request" };

export default function Page() {
  return (
    <RequirePermission anyOf={["replenishment.request"]}>
      <ReplenishmentNew />
    </RequirePermission>
  );
}
