import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EdiConnectionsList } from "@/features/edi/connections";

export const metadata: Metadata = { title: "Supplier EDI" };

export default function Page() {
  return (
    <RequirePermission anyOf={["supplier.edi.view"]}>
      <EdiConnectionsList />
    </RequirePermission>
  );
}
