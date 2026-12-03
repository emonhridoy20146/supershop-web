import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PettyCashPage } from "@/features/finance/petty-cash";

export const metadata: Metadata = { title: "Petty cash float" };

export default async function Page({ params }: PageProps<"/cash/petty-cash/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["petty_cash.manage"]}>
      <PettyCashPage id={id} />
    </RequirePermission>
  );
}
