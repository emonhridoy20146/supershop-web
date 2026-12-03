import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmersList } from "@/features/farm/farmers";

export const metadata: Metadata = { title: "Farmers" };

export default function Page() {
  return (
    <RequirePermission anyOf={["farm.manage", "farm.collect"]}>
      <FarmersList />
    </RequirePermission>
  );
}
