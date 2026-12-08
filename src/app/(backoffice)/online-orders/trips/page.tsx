import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TripsList } from "@/features/trips/trips";

export const metadata: Metadata = { title: "Rider trips" };

export default function Page() {
  return (
    <RequirePermission anyOf={["order.view"]}>
      <TripsList />
    </RequirePermission>
  );
}
