import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ImportWizard } from "@/features/catalog/import-wizard";

export const metadata: Metadata = { title: "Import and export" };

export default function Page() {
  return (
    <RequirePermission anyOf={["product.import", "stock.import", "product.export"]}>
      <ImportWizard />
    </RequirePermission>
  );
}
