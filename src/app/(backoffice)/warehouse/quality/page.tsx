import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { QualityScreen } from "@/features/warehouse/quality";

export const metadata: Metadata = { title: "Quality checks" };

export default function Page() {
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <QualityScreen />
    </RequirePermission>
  );
}
