import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { MaternityList } from "@/features/hr/statutory-pay";

export const metadata: Metadata = { title: "Maternity leave" };

export default function Page() {
  return (
    <RequirePermission anyOf={["leave.view"]}>
      <MaternityList />
    </RequirePermission>
  );
}
