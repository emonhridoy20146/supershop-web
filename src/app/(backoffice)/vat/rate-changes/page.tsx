import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VatRateChangesList } from "@/features/vat-rates/rate-changes";

export const metadata: Metadata = { title: "VAT rate changes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view", "product.view"]}>
      <VatRateChangesList />
    </RequirePermission>
  );
}
