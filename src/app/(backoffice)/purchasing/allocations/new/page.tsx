import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AllocationPlanEditor } from "@/features/purchasing/allocation-editor";

export const metadata: Metadata = { title: "New allocation plan" };

export default function Page() {
  return (
    <RequirePermission anyOf={["allocation.manage"]}>
      <AllocationPlanEditor plan={null} />
    </RequirePermission>
  );
}
