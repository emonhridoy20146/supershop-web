import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DestructionsList } from "@/features/inventory/destructions";

export const metadata: Metadata = { title: "Destruction register" };

export default function Page() {
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <DestructionsList />
    </RequirePermission>
  );
}
