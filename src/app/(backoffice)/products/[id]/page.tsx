import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ProductPage } from "@/features/catalog/product-page";

export const metadata: Metadata = { title: "Product" };

export default async function Page({ params }: PageProps<"/products/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["product.view"]}>
      <ProductPage id={id} />
    </RequirePermission>
  );
}
