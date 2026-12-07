import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { Cohorts } from "@/features/analytics/insights";

export const metadata: Metadata = { title: "Customer cohorts" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <Cohorts />
    </RequirePermission>
  );
}
