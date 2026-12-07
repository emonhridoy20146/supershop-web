import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderSchedulePage } from "@/features/schedules/staff";

export const metadata: Metadata = { title: "Scheduled order" };

export default async function Page({ params }: PageProps<"/online-orders/schedules/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["order.view"]}>
      <OrderSchedulePage id={id} />
    </RequirePermission>
  );
}
