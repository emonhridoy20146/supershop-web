import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LabelsScreen } from "@/features/catalog/labels";

export const metadata: Metadata = { title: "Print labels" };

export default async function Page({ searchParams }: PageProps<"/products/labels">) {
  const { receipt, repack, production } = await searchParams;
  const one = (value: string | string[] | undefined) =>
    typeof value === "string" && value ? value : null;
  return (
    <RequirePermission anyOf={["label.print"]}>
      <LabelsScreen
        receiptId={one(receipt)}
        repackId={one(repack)}
        productionOrderId={one(production)}
      />
    </RequirePermission>
  );
}
