import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PlanTripPage } from "@/features/trips/trips";

export const metadata: Metadata = { title: "Plan a trip" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.assign"]}>
      <PlanTripPage />
    </RequirePermission>
  );
}
