import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderPage } from "@/features/business-sales/orders";

export const metadata: Metadata = { title: "Sales order" };

export default async function Page({ params }: PageProps<"/business-sales/orders/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <OrderPage id={id} />
    </RequirePermission>
  );
}
