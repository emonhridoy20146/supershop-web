import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LocationMappings } from "@/features/couriers/locations";

export const metadata: Metadata = { title: "Courier locations" };

const one = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

export default async function Page({ searchParams }: PageProps<"/couriers/locations">) {
  const query = await searchParams;
  const prefill = {
    ...(one(query.district) ? { district: one(query.district) } : {}),
    ...(one(query.upazila) ? { upazila: one(query.upazila) } : {}),
    ...(one(query.area) ? { area: one(query.area) } : {}),
  };
  return (
    <RequirePermission anyOf={["courier.view"]}>
      <LocationMappings prefill={prefill} />
    </RequirePermission>
  );
}
