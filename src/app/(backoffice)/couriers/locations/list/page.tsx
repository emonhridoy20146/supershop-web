import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CourierLocationList } from "@/features/couriers/locations";

export const metadata: Metadata = { title: "Courier's location list" };

export default function Page() {
  return (
    <RequirePermission anyOf={["courier.view"]}>
      <CourierLocationList />
    </RequirePermission>
  );
}
