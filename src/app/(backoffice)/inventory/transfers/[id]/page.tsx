import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TransferPage } from "@/features/inventory/transfers";

export const metadata: Metadata = { title: "Transfer" };

export default async function Page({ params }: PageProps<"/inventory/transfers/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["transfer.view"]}>
      <TransferPage id={id} />
    </RequirePermission>
  );
}
