import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorPage } from "@/features/investors/investors";

export const metadata: Metadata = { title: "Investor" };

export default async function Page({ params }: PageProps<"/franchise/investors/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorPage id={id} />
    </RequirePermission>
  );
}
