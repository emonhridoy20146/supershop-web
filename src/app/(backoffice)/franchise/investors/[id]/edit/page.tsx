import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorEdit } from "@/features/investors/investors";

export const metadata: Metadata = { title: "Change investor" };

export default async function Page({ params }: PageProps<"/franchise/investors/[id]/edit">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["investor.manage"]}>
      <InvestorEdit id={id} />
    </RequirePermission>
  );
}
