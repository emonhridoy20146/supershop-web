import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AsnPage } from "@/features/procurement/collaboration";

export const metadata: Metadata = { title: "Shipping notice" };

export default async function Page({ params }: PageProps<"/purchasing/asns/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["grn.view"]}>
      <AsnPage id={id} />
    </RequirePermission>
  );
}
