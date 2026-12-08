import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorStatement } from "@/features/investors/investors";

export const metadata: Metadata = { title: "Investor account statement" };

export default async function Page({ params }: PageProps<"/franchise/investors/[id]/statement">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorStatement id={id} />
    </RequirePermission>
  );
}
