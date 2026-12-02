import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PickListPage } from "@/features/warehouse/picking";

export const metadata: Metadata = { title: "Pick list" };

export default async function Page({ params }: PageProps<"/warehouse/picking/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <PickListPage id={id} />
    </RequirePermission>
  );
}
