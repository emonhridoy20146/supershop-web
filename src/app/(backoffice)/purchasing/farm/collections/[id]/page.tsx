import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmCollectionPage } from "@/features/farm/collections";

export const metadata: Metadata = { title: "Farm collection" };

export default async function Page({ params }: PageProps<"/purchasing/farm/collections/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["farm.collect", "farm.payout"]}>
      <FarmCollectionPage id={id} />
    </RequirePermission>
  );
}
