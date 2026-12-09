import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductNew } from "@/features/catalog/product-form";
import { ProductFromProposal } from "@/features/supplier-proposals/product-from-proposal";

export const metadata: Metadata = { title: "Add product" };

export default async function Page({ searchParams }: PageProps<"/products/new">) {
  const { fromProposal } = await searchParams;
  return (
    <RequirePermission anyOf={["product.create"]}>
      {typeof fromProposal === "string" ? (
        <ProductFromProposal proposalId={fromProposal} />
      ) : (
        <ProductNew />
      )}
    </RequirePermission>
  );
}
