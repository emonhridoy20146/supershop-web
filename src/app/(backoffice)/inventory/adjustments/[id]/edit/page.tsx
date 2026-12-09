import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AdjustmentEdit } from "@/features/inventory/adjustment-form";

export const metadata: Metadata = { title: "Edit adjustment" };

export default async function Page({ params }: PageProps<"/inventory/adjustments/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["stock.adjust"]}>
      <AdjustmentEdit id={id} />
    </RequirePermission>
  );
}
