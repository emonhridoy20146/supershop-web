import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderProblems } from "@/features/orders/problems";

export const metadata: Metadata = { title: "Problem reports" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.view"]}>
      <OrderProblems />
    </RequirePermission>
  );
}
