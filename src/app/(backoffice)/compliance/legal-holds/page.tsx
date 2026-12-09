import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LegalHoldsList } from "@/features/legal-holds/legal-holds";

export const metadata: Metadata = { title: "Legal holds" };

export default function Page() {
  return (
    <RequirePermission anyOf={["legal_hold.view"]}>
      <LegalHoldsList />
    </RequirePermission>
  );
}
