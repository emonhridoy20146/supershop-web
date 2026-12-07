import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { CategoryContribution } from "@/features/analytics/insights";

export const metadata: Metadata = { title: "Category contribution" };

export default function Page() {
  return (
    <RequirePermission anyOf={["analytics.view"]}>
      <CategoryContribution />
    </RequirePermission>
  );
}
