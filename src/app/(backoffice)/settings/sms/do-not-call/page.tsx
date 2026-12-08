import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { DoNotCallList } from "@/features/messaging/do-not-call";

export const metadata: Metadata = { title: "Do-not-call list" };

export default function Page() {
  return (
    <RequirePermission anyOf={["sms.view"]}>
      <DoNotCallList />
    </RequirePermission>
  );
}
