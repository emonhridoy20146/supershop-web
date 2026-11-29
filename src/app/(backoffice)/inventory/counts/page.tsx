import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CountsList } from "@/features/inventory/counts";

export const metadata: Metadata = { title: "Stock counts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <CountsList />
    </RequirePermission>
  );
}
