import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ForecastList } from "@/features/analytics/forecasts";

export const metadata: Metadata = { title: "Demand forecast" };

export default function Page() {
  return (
    <RequirePermission anyOf={["forecast.view"]}>
      <ForecastList />
    </RequirePermission>
  );
}
