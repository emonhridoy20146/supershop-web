import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AdjustmentPage } from "@/features/inventory/adjustment-page";

export const metadata: Metadata = { title: "Adjustment" };

export default async function Page({ params }: PageProps<"/inventory/adjustments/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <AdjustmentPage id={id} />
    </RequirePermission>
  );
}
