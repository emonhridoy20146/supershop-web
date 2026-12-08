import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TransferClaims } from "@/features/credit/transfer-claims";

export const metadata: Metadata = { title: "Bank transfer claims" };

export default function Page() {
  return (
    <RequirePermission anyOf={["credit.view"]}>
      <TransferClaims />
    </RequirePermission>
  );
}
