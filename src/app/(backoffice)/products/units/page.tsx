import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { UnitsList } from "@/features/catalog/units";

export const metadata: Metadata = { title: "Units" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.view"]}>
      <UnitsList />
    </RequirePermission>
  );
}
