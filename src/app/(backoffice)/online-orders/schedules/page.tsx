import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OrderSchedulesList } from "@/features/schedules/staff";

export const metadata: Metadata = { title: "Scheduled orders" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.view"]}>
      <OrderSchedulesList />
    </RequirePermission>
  );
}
