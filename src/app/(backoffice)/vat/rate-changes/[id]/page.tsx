import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VatRateChangePage } from "@/features/vat-rates/rate-change-page";

export const metadata: Metadata = { title: "VAT rate change" };

export default async function Page({ params }: PageProps<"/vat/rate-changes/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["vat.view", "product.view"]}>
      <VatRateChangePage id={id} />
    </RequirePermission>
  );
}
