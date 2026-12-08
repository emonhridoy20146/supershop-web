import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { pickOrderIds } from "@/features/dark-store/model";
import { PickPathPage } from "@/features/dark-store/pick-path";

export const metadata: Metadata = { title: "Pick path" };

export default async function Page({ searchParams }: PageProps<"/online-orders/dark-store/pick">) {
  const { orders } = await searchParams;
  const ids = pickOrderIds(typeof orders === "string" ? orders : undefined);
  return (
    <RequirePermission anyOf={["order.pick"]}>
      <PickPathPage orderIds={ids} />
    </RequirePermission>
  );
}
