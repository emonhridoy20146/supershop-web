import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReceiptQualityPage } from "@/features/warehouse/quality";

export const metadata: Metadata = { title: "Receipt quality check" };

export default async function Page({ params }: PageProps<"/warehouse/quality/receipts/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <ReceiptQualityPage id={id} />
    </RequirePermission>
  );
}
