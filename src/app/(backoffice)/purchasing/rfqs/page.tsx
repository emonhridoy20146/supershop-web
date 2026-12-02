import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RfqsList } from "@/features/procurement/rfqs";

export const metadata: Metadata = { title: "Requests for quotation" };

export default function Page() {
  return (
    <RequirePermission anyOf={["rfq.manage", "rfq.award"]}>
      <RfqsList />
    </RequirePermission>
  );
}
