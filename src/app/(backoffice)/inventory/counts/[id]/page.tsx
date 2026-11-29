import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CountPage } from "@/features/inventory/counts";

export const metadata: Metadata = { title: "Stock count" };

export default async function Page({ params }: PageProps<"/inventory/counts/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <CountPage id={id} />
    </RequirePermission>
  );
}
