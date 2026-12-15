import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductNewEntry } from "@/features/catalog/product-new-entry";

export const metadata: Metadata = { title: "Add product" };

export default async function Page({ searchParams }: PageProps<"/products/new">) {
  const { fromProposal } = await searchParams;
  return (
    <RequirePermission anyOf={["product.create"]}>
      <ProductNewEntry fromProposal={typeof fromProposal === "string" ? fromProposal : null} />
    </RequirePermission>
  );
}
