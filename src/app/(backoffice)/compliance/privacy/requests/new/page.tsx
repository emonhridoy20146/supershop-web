import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/states";
import { RequirePermission } from "@/features/auth/require-permission";
import { DataRequestNew } from "@/features/privacy/requests";

export const metadata: Metadata = { title: "Take a data request" };

export default function Page() {
  return (
    <RequirePermission anyOf={["privacy.manage"]}>
      <Suspense fallback={<PageSkeleton />}>
        <DataRequestNew />
      </Suspense>
    </RequirePermission>
  );
}
