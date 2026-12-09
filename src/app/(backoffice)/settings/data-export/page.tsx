import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DataExport } from "@/features/system/data-export";

export const metadata: Metadata = { title: "Data export" };

export default function Page() {
  return (
    <RequirePermission anyOf={["data.export"]}>
      <DataExport />
    </RequirePermission>
  );
}
