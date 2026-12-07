import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { QuoteEdit } from "@/features/business-sales/quotes";

export const metadata: Metadata = { title: "Edit quote" };

export default async function Page({ params }: PageProps<"/business-sales/quotes/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["quote.create"]}>
      <QuoteEdit id={id} />
    </RequirePermission>
  );
}
