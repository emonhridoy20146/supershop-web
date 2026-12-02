import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RfqForm } from "@/features/procurement/rfqs";

export const metadata: Metadata = { title: "New RFQ" };

export default function Page() {
  return (
    <RequirePermission anyOf={["rfq.manage"]}>
      <RfqForm rfq={null} />
    </RequirePermission>
  );
}
