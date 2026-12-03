import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InspectionsList } from "@/features/compliance/work";

export const metadata: Metadata = { title: "Inspections" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.view"]}>
      <InspectionsList />
    </RequirePermission>
  );
}
