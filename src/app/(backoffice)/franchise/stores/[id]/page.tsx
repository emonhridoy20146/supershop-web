import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorStorePage } from "@/features/investors/stores";

export const metadata: Metadata = { title: "Store agreement" };

export default async function Page({ params }: PageProps<"/franchise/stores/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["investor.view"]}>
      <InvestorStorePage id={id} />
    </RequirePermission>
  );
}
