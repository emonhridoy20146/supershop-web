import type { Metadata } from "next";
import { AdBillPage } from "@/features/ad-bookings/bills";
import { RequirePermission } from "@/features/auth/require-permission";

export const metadata: Metadata = { title: "Ad bill" };

export default async function Page({ params }: PageProps<"/accounting/ad-bills/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["ad_booking.view"]}>
      <AdBillPage id={id} />
    </RequirePermission>
  );
}
