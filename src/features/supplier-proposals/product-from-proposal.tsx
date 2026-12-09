"use client";

import type { ProductProposalDto } from "@supershop/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { ErrorState, PageSkeleton } from "@/components/states";
import { Alert } from "@/components/ui/alert";
import { ProductForm } from "@/features/catalog/product-form";
import { api } from "@/lib/api";
import { proposalKeys as keys, proposalRoute } from "./proposal-keys";

/** CAT-02 from SUP-13: the product form pre-filled from a supplier's proposal. */
export function ProductFromProposal({ proposalId }: { proposalId: string }) {
  const router = useRouter();
  const proposal = useQuery({
    queryKey: keys.proposal(proposalId),
    queryFn: () => api.get<ProductProposalDto>(`/product-proposals/${proposalId}`),
  });
  const crumbs = [{ label: "Products", href: "/products" }, { label: "Add" }];
  if (proposal.isPending || proposal.isError)
    return (
      <>
        <PageHeader title="Add product" breadcrumbs={crumbs} />
        {proposal.isPending ? (
          <PageSkeleton />
        ) : (
          <ErrorState error={proposal.error} onRetry={() => void proposal.refetch()} />
        )}
      </>
    );
  const data = proposal.data;
  return (
    <>
      <PageHeader title="Add product" breadcrumbs={crumbs} />
      <Alert tone="info" title={`From ${data.supplier.name}'s proposal ${data.number}`}>
        The name, barcode, MRP and shelf life come from the proposal; choose the category and set
        the selling price. Once added you approve the proposal against it.{" "}
        <Link href={proposalRoute(data.id)} className="underline">
          Back to the proposal
        </Link>
      </Alert>
      <ProductForm
        prefill={{
          name: data.name,
          description: data.description,
          shelfLifeDays: data.shelfLifeDays,
          mrpPaisa: data.proposedMrpPaisa,
          barcode: data.barcode,
        }}
        onCreated={({ variantId }) =>
          router.push(`${proposalRoute(data.id)}?approveWith=${variantId}`)
        }
      />
    </>
  );
}
