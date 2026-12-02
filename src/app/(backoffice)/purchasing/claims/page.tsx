import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ClaimsList } from "@/features/procurement/claims";

export const metadata: Metadata = { title: "Supplier claims" };

export default function Page() {
  return (
    <RequirePermission anyOf={["claim.manage"]}>
      <ClaimsList />
    </RequirePermission>
  );
}
