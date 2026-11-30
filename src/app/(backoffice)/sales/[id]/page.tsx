import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SalePage } from "@/features/sales/sale-page";

export const metadata: Metadata = { title: "Sale" };

export default async function Page({ params }: PageProps<"/sales/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["sale.view", "pos.access"]}>
      <SalePage id={id} />
    </RequirePermission>
  );
}
