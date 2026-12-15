"use client";

import dynamic from "next/dynamic";
import { PageSkeleton } from "@/components/states";
import { ProductNew } from "./product-form";

// Code-split (05 §11): a product made from a supplier's proposal is the rarer way in, so its
// screen loads only when the link from the proposal is followed.
const ProductFromProposal = dynamic(
  async () =>
    (await import("@/features/supplier-proposals/product-from-proposal")).ProductFromProposal,
  { loading: () => <PageSkeleton /> },
);

/** `/products/new`: a blank product, or one started from a supplier's proposal. */
export function ProductNewEntry({ fromProposal }: { fromProposal: string | null }) {
  return fromProposal ? <ProductFromProposal proposalId={fromProposal} /> : <ProductNew />;
}
