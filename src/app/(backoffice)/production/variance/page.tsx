import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductionVariance } from "@/features/production/orders";

export const metadata: Metadata = { title: "Production variance" };

export default function Page() {
  return (
    <RequirePermission anyOf={["production.view"]}>
      <ProductionVariance />
    </RequirePermission>
  );
}
