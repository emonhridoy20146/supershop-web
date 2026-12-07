import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LikeForLike } from "@/features/analytics/insights";

export const metadata: Metadata = { title: "Like-for-like sales" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <LikeForLike />
    </RequirePermission>
  );
}
