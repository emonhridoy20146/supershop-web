import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FiscalReceiptsList } from "@/features/fiscal/receipts";

export const metadata: Metadata = { title: "Fiscal receipts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <FiscalReceiptsList />
    </RequirePermission>
  );
}
