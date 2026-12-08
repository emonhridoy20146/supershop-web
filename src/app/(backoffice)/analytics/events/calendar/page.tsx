import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ForecastCalendar } from "@/features/analytics/forecast-calendar";

export const metadata: Metadata = { title: "Event calendar" };

export default function Page() {
  return (
    <RequirePermission anyOf={["forecast.view"]}>
      <ForecastCalendar />
    </RequirePermission>
  );
}
