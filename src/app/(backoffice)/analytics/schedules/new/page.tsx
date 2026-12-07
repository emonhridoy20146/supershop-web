import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ScheduleNew } from "@/features/analytics/schedules";

export const metadata: Metadata = { title: "New scheduled email" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.manage"]}>
      <ScheduleNew />
    </RequirePermission>
  );
}
