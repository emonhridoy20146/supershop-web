import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { YearEndScreen } from "@/features/finance/year-end";

export const metadata: Metadata = { title: "Year-end closing" };

export default function Page() {
  return (
    <RequirePermission anyOf={["account.view"]}>
      <YearEndScreen />
    </RequirePermission>
  );
}
