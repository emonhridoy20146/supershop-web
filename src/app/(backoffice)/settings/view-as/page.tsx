import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ViewAsHistory } from "@/features/platform/view-as";

export const metadata: Metadata = { title: "View-as sessions" };

export default function Page() {
  return (
    <RequirePermission anyOf={["platform.impersonate"]}>
      <ViewAsHistory />
    </RequirePermission>
  );
}
