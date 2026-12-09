import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderPage } from "@/features/purchasing/purchase-order-page";

export const metadata: Metadata = { title: "Purchase order" };

export default async function Page({ params }: PageProps<"/purchasing/orders/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["po.view"]}>
      <PurchaseOrderPage id={id} />
    </RequirePermission>
  );
}
