import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { HandheldShell } from "@/features/handheld/shell";
import { MyDeliveries } from "@/features/orders/deliveries";

export const metadata: Metadata = { title: "My deliveries" };

export default function Page() {
  return (
    <HandheldShell title="My deliveries">
      <RequirePermission anyOf={["order.deliver"]}>
        <MyDeliveries frame="handheld" />
      </RequirePermission>
    </HandheldShell>
  );
}
