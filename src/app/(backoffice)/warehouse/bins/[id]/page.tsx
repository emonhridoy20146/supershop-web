import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BinPage } from "@/features/warehouse/bin-page";

export const metadata: Metadata = { title: "Bin" };

export default async function Page({ params }: PageProps<"/warehouse/bins/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <BinPage id={id} />
    </RequirePermission>
  );
}
