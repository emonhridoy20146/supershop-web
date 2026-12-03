import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { InspectionNew } from "@/features/compliance/work";

export const metadata: Metadata = { title: "Record an inspection" };

export default function Page() {
  return (
    <RequirePermission anyOf={["compliance.manage"]}>
      <InspectionNew />
    </RequirePermission>
  );
}
