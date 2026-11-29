import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { OperatingRules } from "@/features/settings/operating-rules";

export const metadata: Metadata = { title: "Operating rules" };

export default function Page() {
  return (
    <RequirePermission anyOf={["settings.view"]}>
      <OperatingRules />
    </RequirePermission>
  );
}
