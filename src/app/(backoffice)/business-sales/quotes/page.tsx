import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { QuotesList } from "@/features/business-sales/quotes";

export const metadata: Metadata = { title: "Quotes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["business_customer.view"]}>
      <QuotesList />
    </RequirePermission>
  );
}
