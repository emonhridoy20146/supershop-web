import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CounterActivity } from "@/features/sales/counter-activity";

export const metadata: Metadata = { title: "Counter activity" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sale.activity.view"]}>
      <CounterActivity />
    </RequirePermission>
  );
}
