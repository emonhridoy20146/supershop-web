import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { VisitsList } from "@/features/business-sales/beats";

export const metadata: Metadata = { title: "Visits" };

export default function Page() {
  return (
    <RequirePermission anyOf={["beat.manage"]}>
      <VisitsList />
    </RequirePermission>
  );
}
