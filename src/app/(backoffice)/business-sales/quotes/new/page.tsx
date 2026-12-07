import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { QuoteNew } from "@/features/business-sales/quotes";

export const metadata: Metadata = { title: "New quote" };

export default function Page() {
  return (
    <RequirePermission anyOf={["quote.create"]}>
      <QuoteNew />
    </RequirePermission>
  );
}
