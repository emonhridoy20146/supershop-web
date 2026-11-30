import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { SmsSettings } from "@/features/settings/sms";

export const metadata: Metadata = { title: "SMS" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sms.view"]}>
      <SmsSettings />
    </RequirePermission>
  );
}
