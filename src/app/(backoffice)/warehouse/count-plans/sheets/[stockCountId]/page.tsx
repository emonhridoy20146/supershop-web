import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BinCountSheetPage } from "@/features/warehouse/count-plans";

export const metadata: Metadata = { title: "Bin count sheet" };

export default async function Page({
  params,
}: PageProps<"/warehouse/count-plans/sheets/[stockCountId]">) {
  const { stockCountId } = await params;
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <BinCountSheetPage stockCountId={stockCountId} />
    </RequirePermission>
  );
}
