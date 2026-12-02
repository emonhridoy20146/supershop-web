import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ReplenishmentPage } from "@/features/warehouse/replenishment";

export const metadata: Metadata = { title: "Replenishment request" };

export default async function Page({ params }: PageProps<"/warehouse/replenishment/[id]">) {
  const { id } = await params;
  return (
    <RequirePermission anyOf={["replenishment.request", "replenishment.approve"]}>
      <ReplenishmentPage id={id} />
    </RequirePermission>
  );
}
