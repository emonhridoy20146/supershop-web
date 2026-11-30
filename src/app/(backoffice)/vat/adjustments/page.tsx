import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VatAdjustments } from "@/features/vat/input-credit";

export const metadata: Metadata = { title: "VAT adjustments" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <VatAdjustments />
    </RequirePermission>
  );
}
