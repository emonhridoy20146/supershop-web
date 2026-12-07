import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ForecastPage } from "@/features/analytics/forecasts";

export const metadata: Metadata = { title: "Product forecast" };

export default async function Page({ params }: PageProps<"/analytics/forecasts/[variantId]">) {
  const { variantId } = await params;
  return (
    <RequirePermission anyOf={["forecast.view"]}>
      <ForecastPage variantId={variantId} />
    </RequirePermission>
  );
}
