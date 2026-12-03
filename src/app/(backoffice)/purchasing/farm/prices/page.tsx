import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { FarmPricesScreen } from "@/features/farm/prices";

export const metadata: Metadata = { title: "Benchmark prices" };

export default function Page() {
  return (
    <RequirePermission anyOf={["farm.manage", "farm.collect"]}>
      <FarmPricesScreen />
    </RequirePermission>
  );
}
