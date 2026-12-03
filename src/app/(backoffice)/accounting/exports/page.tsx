import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { BookExportsScreen } from "@/features/finance/year-end";

export const metadata: Metadata = { title: "Exports for auditors" };

export default function Page() {
  return (
    <RequirePermission anyOf={["audit_export.run"]}>
      <BookExportsScreen />
    </RequirePermission>
  );
}
