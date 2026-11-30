import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/states";
import { RequirePermission } from "@/features/auth/require-permission";
import { CollectionNew } from "@/features/credit/collections";

export const metadata: Metadata = { title: "Receive payment" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.collect"]}>
      <Suspense fallback={<PageSkeleton />}>
        <CollectionNew />
      </Suspense>
    </RequirePermission>
  );
}
