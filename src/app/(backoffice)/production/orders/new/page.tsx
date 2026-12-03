import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/states";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductionOrderNew } from "@/features/production/orders";

export const metadata: Metadata = { title: "New production order" };

export default function Page() {
  return (
    <RequirePermission anyOf={["production.run"]}>
      <Suspense fallback={<PageSkeleton />}>
        <ProductionOrderNew />
      </Suspense>
    </RequirePermission>
  );
}
