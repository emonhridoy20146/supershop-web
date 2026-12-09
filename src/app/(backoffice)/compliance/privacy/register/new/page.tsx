import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { ActivityForm } from "@/features/privacy/register";

export const metadata: Metadata = { title: "Add a processing activity" };

export default function Page() {
  return (
    <RequirePermission anyOf={["privacy.manage"]}>
      <ActivityForm existing={null} />
    </RequirePermission>
  );
}
