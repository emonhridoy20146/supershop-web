import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderBoard } from "@/features/orders/board";

export const metadata: Metadata = { title: "Online orders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.view"]}>
      <OrderBoard />
    </RequirePermission>
  );
}
