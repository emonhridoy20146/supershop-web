import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FunderClaimsList } from "@/features/funder-claims/claims";

export const metadata: Metadata = { title: "Funder claims" };

export default function Page() {
  return (
    <RequirePermission anyOf={["promotion.view"]}>
      <FunderClaimsList />
    </RequirePermission>
  );
}
