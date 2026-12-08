import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AllocationPlansList } from "@/features/purchasing/allocations";

export const metadata: Metadata = { title: "Allocation plans" };

export default function Page() {
  return (
    <RequirePermission anyOf={["po.view"]}>
      <AllocationPlansList />
    </RequirePermission>
  );
}
