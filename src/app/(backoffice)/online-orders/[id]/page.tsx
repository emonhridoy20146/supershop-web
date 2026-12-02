import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { StaffOrderPage } from "@/features/orders/order-page";

export const metadata: Metadata = { title: "Online order" };

export default async function Page({ params }: PageProps<"/online-orders/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["order.view"]}>
      <StaffOrderPage id={id} />
    </RequirePermission>
  );
}
