import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PurchaseOrderEdit } from "@/features/purchasing/purchase-order-form";

export const metadata: Metadata = { title: "Edit purchase order" };

export default async function Page({ params }: PageProps<"/purchasing/orders/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["po.create"]}>
      <PurchaseOrderEdit id={id} />
    </RequirePermission>
  );
}
