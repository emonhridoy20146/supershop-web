import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CourierBookingPage } from "@/features/couriers/bookings";

export const metadata: Metadata = { title: "Courier booking" };

export default async function Page({ params }: PageProps<"/couriers/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["courier.view"]}>
      <CourierBookingPage id={id} />
    </RequirePermission>
  );
}
