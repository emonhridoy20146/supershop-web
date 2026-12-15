import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ClaimPage } from "@/features/procurement/claim-page";

export const metadata: Metadata = { title: "Supplier claim" };

export default async function Page({ params }: PageProps<"/purchasing/claims/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["claim.manage"]}>
      <ClaimPage id={id} />
    </RequirePermission>
  );
}
