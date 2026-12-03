import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/states";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductProposalPage } from "@/features/supplier-proposals/staff";

export const metadata: Metadata = { title: "Product proposal" };

export default async function Page({ params }: PageProps<"/purchasing/product-proposals/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["supplier.view"]}>
      <Suspense fallback={<PageSkeleton />}>
        <ProductProposalPage id={id} />
      </Suspense>
    </RequirePermission>
  );
}
