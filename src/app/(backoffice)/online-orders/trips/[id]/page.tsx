import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { TripPage } from "@/features/trips/trips";

export const metadata: Metadata = { title: "Rider trip" };

export default async function Page({ params }: PageProps<"/online-orders/trips/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["order.view"]}>
      <TripPage id={id} />
    </RequirePermission>
  );
}
