import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { EventPage } from "@/features/analytics/forecast-event-page";

export const metadata: Metadata = { title: "Forecast event" };

export default async function Page({ params }: PageProps<"/analytics/events/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["forecast.view"]}>
      <EventPage id={id} />
    </RequirePermission>
  );
}
