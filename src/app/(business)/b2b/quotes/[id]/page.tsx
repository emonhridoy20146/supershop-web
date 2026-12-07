import type { Metadata } from "next";
import { PortalQuote } from "@/features/business-portal/documents";

export const metadata: Metadata = { title: "Quote" };

export default async function Page({ params }: PageProps<"/b2b/quotes/[id]">) {
  const { id } = await params;
  return <PortalQuote id={id} />;
}
