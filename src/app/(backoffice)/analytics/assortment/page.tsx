import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { AssortmentList } from "@/features/analytics/assortment";

export const metadata: Metadata = { title: "Assortment classes" };

export default function Page() {
  return (
    <RequirePermission anyOf={["forecast.view"]}>
      <AssortmentList />
    </RequirePermission>
  );
}
