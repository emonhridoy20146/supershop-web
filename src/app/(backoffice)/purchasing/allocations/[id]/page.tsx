import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AllocationPlanPage } from "@/features/purchasing/allocation-page";

export const metadata: Metadata = { title: "Allocation plan" };

export default async function Page({ params }: PageProps<"/purchasing/allocations/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["po.view"]}>
      <AllocationPlanPage id={id} />
    </RequirePermission>
  );
}
