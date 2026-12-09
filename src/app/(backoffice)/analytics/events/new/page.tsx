import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EventNew } from "@/features/analytics/forecast-event-new";

export const metadata: Metadata = { title: "New forecast event" };

export default function Page() {
  return (
    <RequirePermission anyOf={["forecast.manage"]}>
      <EventNew />
    </RequirePermission>
  );
}
