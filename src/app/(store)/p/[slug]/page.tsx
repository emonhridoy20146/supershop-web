import type { Metadata } from "next";
import { StoreProductPage } from "@/features/store/catalog";

export const metadata: Metadata = { title: "Product" };

/** PUBLIC: one product (ONL-01). */
export default async function Page({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  return <StoreProductPage slug={slug} />;
}
