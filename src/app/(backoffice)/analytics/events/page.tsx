import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EventsList } from "@/features/analytics/forecast-events";

export const metadata: Metadata = { title: "Forecast events" };

export default function Page() {
  return (
    <RequirePermission anyOf={["forecast.view"]}>
      <EventsList />
    </RequirePermission>
  );
}
