import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DelegationsList } from "@/features/workflow/delegations";

export const metadata: Metadata = { title: "Delegations" };

export default function Page() {
  return (
    <RequirePermission anyOf={["approval.view"]}>
      <DelegationsList />
    </RequirePermission>
  );
}
