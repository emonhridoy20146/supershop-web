import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FunderClaimPage } from "@/features/funder-claims/claim-page";

export const metadata: Metadata = { title: "Funder claim" };

export default async function Page({ params }: PageProps<"/promotions/claims/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["promotion.view"]}>
      <FunderClaimPage id={id} />
    </RequirePermission>
  );
}
