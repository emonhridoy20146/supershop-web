import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DataMap } from "@/features/privacy/data-map";

export const metadata: Metadata = { title: "Personal data map" };

export default function Page() {
  return (
    <RequirePermission anyOf={["privacy.view"]}>
      <DataMap />
    </RequirePermission>
  );
}
