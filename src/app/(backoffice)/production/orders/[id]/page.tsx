import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductionOrderPage } from "@/features/production/orders";

export const metadata: Metadata = { title: "Production order" };

export default async function Page({ params }: PageProps<"/production/orders/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["production.view"]}>
      <ProductionOrderPage id={id} />
    </RequirePermission>
  );
}
