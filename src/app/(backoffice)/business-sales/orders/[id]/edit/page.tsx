import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderEdit } from "@/features/business-sales/orders";

export const metadata: Metadata = { title: "Edit sales order" };

export default async function Page({ params }: PageProps<"/business-sales/orders/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["sales_order.manage"]}>
      <OrderEdit id={id} />
    </RequirePermission>
  );
}
