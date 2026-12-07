import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { QuotePage } from "@/features/business-sales/quotes";

export const metadata: Metadata = { title: "Quote" };

export default async function Page({ params }: PageProps<"/business-sales/quotes/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <QuotePage id={id} />
    </RequirePermission>
  );
}
