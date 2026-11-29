import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CreditAccountPage } from "@/features/credit/credit";

export const metadata: Metadata = { title: "Credit account" };

export default async function Page({ params }: PageProps<"/credit/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <CreditAccountPage customerId={id} />
    </RequirePermission>
  );
}
