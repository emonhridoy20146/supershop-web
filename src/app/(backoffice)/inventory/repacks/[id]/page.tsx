import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RepackPage } from "@/features/inventory/repack-page";

export const metadata: Metadata = { title: "Repack" };

export default async function Page({ params }: PageProps<"/inventory/repacks/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <RepackPage id={id} />
    </RequirePermission>
  );
}
