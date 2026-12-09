import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderProblemPage } from "@/features/orders/problem-page";

export const metadata: Metadata = { title: "Problem report" };

export default async function Page({ params }: PageProps<"/online-orders/problems/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["order.view"]}>
      <OrderProblemPage id={id} />
    </RequirePermission>
  );
}
