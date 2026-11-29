import type { Metadata } from "next";
import { RequirePermission } from "@/features/auth/require-permission";
import { RoleNew } from "@/features/settings/role-page";

export const metadata: Metadata = { title: "Add role" };

export default function Page() {
  return (
    <RequirePermission anyOf={["role.manage"]}>
      <RoleNew />
    </RequirePermission>
  );
}
