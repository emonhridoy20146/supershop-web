import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FiscalReceiptPage } from "@/features/fiscal/receipt-page";

export const metadata: Metadata = { title: "Fiscal receipt" };

export default async function Page({ params }: PageProps<"/vat/fiscal/receipts/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["vat.view"]}>
      <FiscalReceiptPage id={id} />
    </RequirePermission>
  );
}
