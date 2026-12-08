import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TransferClaimPage } from "@/features/credit/transfer-claims";

export const metadata: Metadata = { title: "Bank transfer claim" };

export default async function Page({ params }: PageProps<"/credit/transfer-claims/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <TransferClaimPage id={id} />
    </RequirePermission>
  );
}
