import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VatReturn } from "@/features/vat/compliance";

export const metadata: Metadata = { title: "VAT return (Mushak 9.1)" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <VatReturn />
    </RequirePermission>
  );
}
