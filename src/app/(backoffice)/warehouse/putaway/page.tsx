import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { PutawayScreen } from "@/features/warehouse/putaway";

export const metadata: Metadata = { title: "Put-away" };

export default function Page() {
  return (
    <RequirePermission anyOf={["warehouse.view"]}>
      <PutawayScreen />
    </RequirePermission>
  );
}
