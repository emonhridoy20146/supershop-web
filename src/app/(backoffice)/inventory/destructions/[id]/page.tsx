import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DestructionPage } from "@/features/inventory/destructions";

export const metadata: Metadata = { title: "Destruction" };

export default async function Page({ params }: PageProps<"/inventory/destructions/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["stock.view"]}>
      <DestructionPage id={id} />
    </RequirePermission>
  );
}
