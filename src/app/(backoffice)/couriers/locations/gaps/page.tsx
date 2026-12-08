import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LocationGaps } from "@/features/couriers/locations";

export const metadata: Metadata = { title: "Places not mapped" };

export default async function Page({ searchParams }: PageProps<"/couriers/locations/gaps">) {
  const { courier } = await searchParams;
  return (
    <RequirePermission anyOf={["courier.view"]}>
      <LocationGaps initialCourier={typeof courier === "string" ? courier : undefined} />
    </RequirePermission>
  );
}
