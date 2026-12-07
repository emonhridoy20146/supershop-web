import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SchedulesList } from "@/features/analytics/schedules";

export const metadata: Metadata = { title: "Scheduled emails" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.manage"]}>
      <SchedulesList />
    </RequirePermission>
  );
}
