import type { Metadata } from "next";
import { StoreBrowse } from "@/features/store/catalog";

export const metadata: Metadata = { title: "Shop" };

/** PUBLIC: one category's products (ONL-01). */
export default async function Page({ params }: PageProps<"/c/[id]">) {
  const { id } = await params;
  return <StoreBrowse categoryId={id} />;
}
