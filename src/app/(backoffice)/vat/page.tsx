import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VatSummary } from "@/features/vat/summary";

export const metadata: Metadata = { title: "VAT summary" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <VatSummary />
    </RequirePermission>
  );
}
