import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InvestorNew } from "@/features/investors/investors";

export const metadata: Metadata = { title: "Add an investor" };

export default function Page() {
  return (
    <RequirePermission anyOf={["investor.manage"]}>
      <InvestorNew />
    </RequirePermission>
  );
}
