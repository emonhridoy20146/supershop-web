import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { LossPrevention } from "@/features/analytics/insights";

export const metadata: Metadata = { title: "Loss prevention" };

export default function Page() {
  return (
    <RequirePermission anyOf={["loss_prevention.view"]}>
      <LossPrevention />
    </RequirePermission>
  );
}
