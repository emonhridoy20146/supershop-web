import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RepacksList } from "@/features/inventory/repacks";

export const metadata: Metadata = { title: "Repacking" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <RepacksList />
    </RequirePermission>
  );
}
