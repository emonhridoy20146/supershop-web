import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/states";
import { RequirePermission } from "@/features/auth/require-permission";
import { LegalHoldNew } from "@/features/legal-holds/legal-holds";

export const metadata: Metadata = { title: "Place a legal hold" };

export default function Page() {
  return (
    <RequirePermission anyOf={["legal_hold.manage"]}>
      <Suspense fallback={<PageSkeleton />}>
        <LegalHoldNew />
      </Suspense>
    </RequirePermission>
  );
}
