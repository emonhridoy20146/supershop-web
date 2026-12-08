import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorStoreNew } from "@/features/investors/stores";

export const metadata: Metadata = { title: "Sign a store agreement" };

export default async function Page({ searchParams }: PageProps<"/franchise/stores/new">) {
  const { investorId } = await searchParams;
  return (
    <RequirePermission anyOf={["investor.manage"]}>
      <InvestorStoreNew investorId={typeof investorId === "string" ? investorId : null} />
    </RequirePermission>
  );
}
