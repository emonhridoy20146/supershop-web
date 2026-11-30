import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CollectionPage } from "@/features/credit/collections";

export const metadata: Metadata = { title: "Payment received" };

export default async function Page({ params }: PageProps<"/credit/collections/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["credit.view", "credit.collect"]}>
      <CollectionPage id={id} />
    </RequirePermission>
  );
}
