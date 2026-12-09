import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/states";
import { RequirePermission } from "@/features/auth/require-permission";
import { LicenceNew } from "@/features/compliance/licence-form";

export const metadata: Metadata = { title: "Add a licence" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.manage"]}>
      <Suspense fallback={<PageSkeleton />}>
        <LicenceNew />
      </Suspense>
    </RequirePermission>
  );
}
