import type { Metadata } from "next";
import { StoreBrowse } from "@/features/store/catalog";

export const metadata: Metadata = { title: { absolute: "Howlader Supershop · Order online" } };

/** PUBLIC (06 §3): the storefront's home — categories, search and products (ONL-01). */
export default function Page() {
  return <StoreBrowse />;
}
