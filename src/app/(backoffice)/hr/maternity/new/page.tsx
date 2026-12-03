import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { MaternityNew } from "@/features/hr/statutory-pay";

export const metadata: Metadata = { title: "Record maternity leave" };

export default function Page() {
  return (
    <RequirePermission anyOf={["leave.approve"]}>
      <MaternityNew />
    </RequirePermission>
  );
}
