import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/states";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductionSheet } from "@/features/production/orders";

export const metadata: Metadata = { title: "Production sheet" };

export default function Page() {
  return (
    <RequirePermission anyOf={["production.view"]}>
      <Suspense fallback={<PageSkeleton />}>
        <ProductionSheet />
      </Suspense>
    </RequirePermission>
  );
}
